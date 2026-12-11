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


class TestProfile:
    """Тесты управления профилем"""

    @pytest.fixture
    async def authenticated_owner(self, client: AsyncClient):
        """Фикстура: регистрируем компанию и получаем токен владельца"""
        payload = {
            "company": COMPANY_DATA,
            "owner": OWNER_DATA
        }
        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 201

        login_payload = {
            "email": OWNER_DATA["email"],
            "password": OWNER_DATA["password"]
        }
        login_response = await client.post("/api/v1/auth/login", json=login_payload)
        assert login_response.status_code == 200
        token = login_response.json()["access_token"]

        return {
            "email": OWNER_DATA["email"],
            "token": token,
            "headers": {"Authorization": f"Bearer {token}"}
        }

    @pytest.fixture
    async def authenticated_employee(self, client: AsyncClient, authenticated_owner, setup_database):
        """Фикстура: регистрируем сотрудника и получаем его токен"""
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

        login_payload = {
            "email": EMPLOYEE_DATA["email"],
            "password": EMPLOYEE_DATA["password"]
        }
        login_response = await client.post("/api/v1/auth/login", json=login_payload)
        assert login_response.status_code == 200
        token = login_response.json()["access_token"]

        return {
            "email": EMPLOYEE_DATA["email"],
            "token": token,
            "headers": {"Authorization": f"Bearer {token}"}
        }


class TestGetProfile(TestProfile):
    """Тесты получения профиля"""

    @pytest.mark.asyncio
    async def test_get_profile_success_owner(self, client: AsyncClient, authenticated_owner):
        """Успешное получение профиля владельца"""
        response = await client.get(
            "/api/v1/users/me/profile",
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()

        assert data["email"] == authenticated_owner["email"]
        assert data["full_name"] == OWNER_DATA["full_name"]
        assert data["role"] == "owner"
        assert "id" in data
        assert "is_active" in data
        assert "created_at" in data

    @pytest.mark.asyncio
    async def test_get_profile_success_employee(self, client: AsyncClient, authenticated_employee):
        """Успешное получение профиля сотрудника"""
        response = await client.get(
            "/api/v1/users/me/profile",
            headers=authenticated_employee["headers"]
        )

        assert response.status_code == 200
        data = response.json()

        assert data["email"] == authenticated_employee["email"]
        assert data["full_name"] == EMPLOYEE_DATA["full_name"]
        assert data["role"] == "employee"

    @pytest.mark.asyncio
    async def test_get_profile_without_auth(self, client: AsyncClient):
        """Попытка получить профиль без авторизации"""
        response = await client.get("/api/v1/users/me/profile")

        assert response.status_code == 401

    @pytest.mark.asyncio
    async def test_get_profile_with_invalid_token(self, client: AsyncClient):
        """Попытка получить профиль с невалидным токеном"""
        headers = {"Authorization": "Bearer invalid_token"}
        response = await client.get(
            "/api/v1/users/me/profile",
            headers=headers
        )

        assert response.status_code == 401


class TestUpdateProfile(TestProfile):
    """Тесты обновления профиля"""

    @pytest.mark.asyncio
    async def test_update_profile_success(self, client: AsyncClient, authenticated_owner):
        """Успешное обновление профиля"""
        update_data = {
            "phone": "+79001234567",
            "city": "Москва",
            "about": "Опытный разработчик",
            "telegram": "@test_user"
        }

        response = await client.patch(
            "/api/v1/users/me/profile",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()

        assert data["success"] == True
        assert data["message"] == "Профиль успешно обновлен"

        profile = data["profile"]
        assert profile["phone"] == update_data["phone"]
        assert profile["city"] == update_data["city"]
        assert profile["about"] == update_data["about"]
        assert profile["telegram"] == update_data["telegram"]

    @pytest.mark.asyncio
    async def test_update_profile_partial(self, client: AsyncClient, authenticated_owner):
        """Частичное обновление профиля"""
        update_data = {
            "city": "Санкт-Петербург"
        }

        response = await client.patch(
            "/api/v1/users/me/profile",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()

        assert data["success"] == True
        profile = data["profile"]
        assert profile["city"] == update_data["city"]

    @pytest.mark.asyncio
    async def test_update_profile_without_auth(self, client: AsyncClient):
        """Попытка обновить профиль без авторизации"""
        update_data = {
            "city": "Москва"
        }

        response = await client.patch(
            "/api/v1/users/me/profile",
            json=update_data
        )

        assert response.status_code == 401

    @pytest.mark.asyncio
    async def test_update_profile_empty_body(self, client: AsyncClient, authenticated_owner):
        """Обновление профиля с пустым телом"""
        response = await client.patch(
            "/api/v1/users/me/profile",
            json={},
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200

    @pytest.mark.asyncio
    async def test_update_profile_avatar_url(self, client: AsyncClient, authenticated_owner):
        """Обновление аватара"""
        update_data = {
            "avatar_url": "https://example.com/avatar.jpg"
        }

        response = await client.patch(
            "/api/v1/users/me/profile",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()
        assert data["profile"]["avatar_url"] == update_data["avatar_url"]

    @pytest.mark.asyncio
    async def test_update_profile_notify_by_email(self, client: AsyncClient, authenticated_owner):
        """Обновление настройки уведомлений"""
        update_data = {
            "notify_by_email": False
        }

        response = await client.patch(
            "/api/v1/users/me/profile",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()
        assert data["profile"]["notify_by_email"] == False

    @pytest.mark.asyncio
    async def test_update_profile_full_name(self, client: AsyncClient, authenticated_owner):
        """Обновление ФИО"""
        update_data = {
            "full_name": "Иванов Иван Петрович"
        }

        response = await client.patch(
            "/api/v1/users/me/profile",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()
        assert data["profile"]["full_name"] == update_data["full_name"]

    @pytest.mark.asyncio
    async def test_get_profile_after_update(self, client: AsyncClient, authenticated_owner):
        """Проверка, что обновления сохраняются"""
        update_data = {
            "phone": "+79009999999",
            "city": "Казань"
        }

        await client.patch(
            "/api/v1/users/me/profile",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        response = await client.get(
            "/api/v1/users/me/profile",
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()
        assert data["phone"] == update_data["phone"]
        assert data["city"] == update_data["city"]