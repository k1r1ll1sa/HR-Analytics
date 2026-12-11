import pytest
from httpx import AsyncClient
import jwt
from app.core.config import settings

COMPANY_DATA = {
    "name": "Тестовая компания",
    "inn": "1234567890",
    "description": "Тестовое описание",
    "logo_url": None
}

OWNER_DATA = {
    "full_name": "Иванов Иван Иванович",
    "email": "owner@test.com",
    "password": "MyStr0ng!Pass"
}

EMPLOYEE_DATA = {
    "full_name": "Петров Петр Петрович",
    "email": "employee@test.com",
    "password": "An0ther!Pass"
}


class TestLogin:
    """Тесты эндпоинта авторизации"""

    @pytest.fixture
    async def registered_owner(self, client: AsyncClient):
        """Фикстура: регистрируем владельца и возвращаем его учётные данные"""
        payload = {
            "company": COMPANY_DATA,
            "owner": OWNER_DATA
        }
        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 201
        return {
            "email": OWNER_DATA["email"],
            "password": OWNER_DATA["password"],
            "role": "owner"
        }

    @pytest.fixture
    async def registered_employee(self, client: AsyncClient, registered_owner, setup_database):
        """Фикстура: регистрируем сотрудника в компании владельца"""
        test_session_local = setup_database

        from app.models.company import Department
        from sqlalchemy import select

        async with test_session_local() as session:
            stmt = select(Department).limit(1)
            result = await session.execute(stmt)
            dept = result.scalar_one_or_none()
            company_id = str(dept.company_id) if dept else None
            department_id = str(dept.id) if dept else None

        payload = {
            "employee": EMPLOYEE_DATA,
            "company_id": company_id,
            "department_id": department_id
        }
        response = await client.post("/api/v1/register/employee", json=payload)
        assert response.status_code == 201

        return {
            "email": EMPLOYEE_DATA["email"],
            "password": EMPLOYEE_DATA["password"],
            "role": "employee"
        }

    @pytest.mark.asyncio
    async def test_login_success_owner(self, client: AsyncClient, registered_owner):
        """Успешный вход владельца"""
        payload = {
            "email": registered_owner["email"],
            "password": registered_owner["password"]
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 200
        data = response.json()

        assert "access_token" in data
        assert "token_type" in data
        assert data["token_type"] == "bearer"
        assert len(data["access_token"]) > 0

        decoded = jwt.decode(
            data["access_token"],
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        assert "sub" in decoded
        assert "role" in decoded
        assert decoded["role"] == "owner"
        assert "exp" in decoded

    @pytest.mark.asyncio
    async def test_login_success_employee(self, client: AsyncClient, registered_employee):
        """Успешный вход сотрудника"""
        payload = {
            "email": registered_employee["email"],
            "password": registered_employee["password"]
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 200
        data = response.json()

        assert "access_token" in data
        assert data["token_type"] == "bearer"

        decoded = jwt.decode(
            data["access_token"],
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        assert decoded["role"] == "employee"

    @pytest.mark.asyncio
    async def test_login_wrong_password(self, client: AsyncClient, registered_owner):
        """Вход с неверным паролем"""
        payload = {
            "email": registered_owner["email"],
            "password": "WrongPassword123!"
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 401
        assert "Неверный email или пароль" in response.json()["detail"]

    @pytest.mark.asyncio
    async def test_login_nonexistent_email(self, client: AsyncClient):
        """Вход с несуществующим email"""
        payload = {
            "email": "nonexistent@test.com",
            "password": "MyStr0ng!Pass"
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 401
        assert "Неверный email или пароль" in response.json()["detail"]

    @pytest.mark.asyncio
    async def test_login_invalid_email_format(self, client: AsyncClient):
        """Вход с невалидным форматом email"""
        payload = {
            "email": "not-an-email",
            "password": "MyStr0ng!Pass"
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_login_missing_password(self, client: AsyncClient, registered_owner):
        """Вход без пароля"""
        payload = {
            "email": registered_owner["email"]
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_login_missing_email(self, client: AsyncClient):
        """Вход без email"""
        payload = {
            "password": "MyStr0ng!Pass"
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_login_empty_body(self, client: AsyncClient):
        """Вход с пустым телом запроса"""
        response = await client.post("/api/v1/auth/login", json={})

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_login_returns_valid_jwt(self, client: AsyncClient, registered_owner):
        """Токен должен быть валидным JWT с правильными claims"""
        payload = {
            "email": registered_owner["email"],
            "password": registered_owner["password"]
        }

        response = await client.post("/api/v1/auth/login", json=payload)
        assert response.status_code == 200

        token = response.json()["access_token"]

        decoded = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"verify_exp": True}
        )

        assert "sub" in decoded
        assert "role" in decoded
        assert "exp" in decoded
        assert isinstance(decoded["sub"], str)
        assert decoded["role"] == registered_owner["role"]

    @pytest.mark.asyncio
    async def test_login_inactive_user(self, client: AsyncClient, registered_owner, setup_database):
        """Вход неактивного пользователя должен быть запрещён"""
        test_session_local = setup_database

        from app.models.user import User
        from sqlalchemy import select

        async with test_session_local() as session:
            stmt = select(User).where(User.email == registered_owner["email"])
            result = await session.execute(stmt)
            user = result.scalar_one_or_none()
            if user:
                user.is_active = False
                await session.commit()

        payload = {
            "email": registered_owner["email"],
            "password": registered_owner["password"]
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 401
        assert "Неверный email или пароль" in response.json()["detail"]

    @pytest.mark.asyncio
    async def test_login_case_sensitive_email(self, client: AsyncClient, registered_owner):
        """Email должен быть чувствителен к регистру"""
        payload = {
            "email": registered_owner["email"].upper(),
            "password": registered_owner["password"]
        }

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 401