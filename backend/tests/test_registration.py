import pytest
from httpx import AsyncClient
from sqlalchemy import select
from app.models.company import Department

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


class TestRegisterCompanyWithOwner:
    """Тесты регистрации компании с владельцем"""

    @pytest.mark.asyncio
    async def test_register_company_success(self, client: AsyncClient):
        """Успешная регистрация компании с владельцем"""
        payload = {
            "company": COMPANY_DATA,
            "owner": OWNER_DATA
        }

        response = await client.post("/api/v1/register/company", json=payload)

        assert response.status_code == 201
        data = response.json()

        assert data["message"] == "Компания и владелец успешно зарегистрированы"
        assert "user" in data
        assert "company" in data

        user = data["user"]
        assert user["email"] == OWNER_DATA["email"]
        assert user["full_name"] == OWNER_DATA["full_name"]
        assert user["role"] == "owner"
        assert "id" in user

        company = data["company"]
        assert company["name"] == COMPANY_DATA["name"]
        assert company["inn"] == COMPANY_DATA["inn"]
        assert "id" in company

    @pytest.mark.asyncio
    async def test_register_company_duplicate_email(self, client: AsyncClient):
        """Попытка регистрации с уже существующим email"""
        payload = {
            "company": COMPANY_DATA,
            "owner": OWNER_DATA
        }

        response1 = await client.post("/api/v1/register/company", json=payload)
        assert response1.status_code == 201

        response2 = await client.post("/api/v1/register/company", json=payload)
        assert response2.status_code == 400
        assert "уже существует" in response2.json()["detail"]

    @pytest.mark.asyncio
    async def test_register_company_invalid_inn(self, client: AsyncClient):
        """Регистрация с невалидным ИНН"""
        payload = {
            "company": {
                "name": "Тест",
                "inn": "12345",
                "description": None,
                "logo_url": None
            },
            "owner": OWNER_DATA
        }

        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_register_company_empty_name(self, client: AsyncClient):
        """Регистрация с пустым названием компании"""
        payload = {
            "company": {
                "name": "   ",
                "inn": "1234567890",
                "description": None,
                "logo_url": None
            },
            "owner": OWNER_DATA
        }

        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_register_company_weak_password(self, client: AsyncClient):
        """Регистрация со слабым паролем"""
        payload = {
            "company": COMPANY_DATA,
            "owner": {
                "full_name": "Иванов Иван Иванович",
                "email": "owner2@test.com",
                "password": "12345"
            }
        }

        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_register_company_invalid_email(self, client: AsyncClient):
        """Регистрация с невалидным email"""
        payload = {
            "company": COMPANY_DATA,
            "owner": {
                "full_name": "Иванов Иван Иванович",
                "email": "not-an-email",
                "password": "MyStr0ng!Pass"
            }
        }

        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_register_company_invalid_full_name(self, client: AsyncClient):
        """Регистрация с невалидным ФИО"""
        payload = {
            "company": COMPANY_DATA,
            "owner": {
                "full_name": "Иванов",
                "email": "owner3@test.com",
                "password": "MyStr0ng!Pass"
            }
        }

        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 422


class TestRegisterEmployee:
    """Тесты регистрации сотрудника"""

    @pytest.fixture
    async def registered_company_with_department(self, client: AsyncClient, setup_database):
        """Фикстура: регистрируем компанию и возвращаем company_id и department_id"""
        test_session_local = setup_database

        payload = {
            "company": COMPANY_DATA,
            "owner": OWNER_DATA
        }
        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 201
        company_data = response.json()["company"]
        company_id = company_data["id"]

        from app.models.company import Department
        from sqlalchemy import select

        async with test_session_local() as session:
            stmt = select(Department).where(Department.company_id == company_id)
            result = await session.execute(stmt)
            dept = result.scalar_one_or_none()
            assert dept is not None, "Отдел 'руководство' не был создан"
            department_id = str(dept.id)

        return {
            "company_id": company_id,
            "department_id": department_id
        }

    @pytest.mark.asyncio
    async def test_register_employee_success(self, client: AsyncClient, registered_company_with_department):
        """Успешная регистрация сотрудника"""
        payload = {
            "employee": EMPLOYEE_DATA,
            "company_id": registered_company_with_department["company_id"],
            "department_id": registered_company_with_department["department_id"]
        }

        response = await client.post("/api/v1/register/employee", json=payload)

        assert response.status_code == 201
        data = response.json()

        assert data["message"] == "Сотрудник успешно зарегистрирован"
        assert "user" in data
        assert "company" in data

        user = data["user"]
        assert user["email"] == EMPLOYEE_DATA["email"]
        assert user["full_name"] == EMPLOYEE_DATA["full_name"]
        assert user["role"] == "employee"

    @pytest.mark.asyncio
    async def test_register_employee_duplicate_email(self, client: AsyncClient, registered_company_with_department):
        """Попытка регистрации сотрудника с существующим email"""
        payload = {
            "employee": EMPLOYEE_DATA,
            "company_id": registered_company_with_department["company_id"],
            "department_id": registered_company_with_department["department_id"]
        }

        response1 = await client.post("/api/v1/register/employee", json=payload)
        assert response1.status_code == 201

        response2 = await client.post("/api/v1/register/employee", json=payload)
        assert response2.status_code == 400
        assert "уже существует" in response2.json()["detail"]

    @pytest.mark.asyncio
    async def test_register_employee_nonexistent_company(self, client: AsyncClient):
        """Регистрация сотрудника в несуществующей компании"""
        payload = {
            "employee": EMPLOYEE_DATA,
            "company_id": "00000000-0000-0000-0000-000000000000",
            "department_id": "00000000-0000-0000-0000-000000000000"
        }

        response = await client.post("/api/v1/register/employee", json=payload)
        assert response.status_code == 400
        assert "не найдена" in response.json()["detail"]

    @pytest.mark.asyncio
    async def test_register_employee_invalid_company_id(self, client: AsyncClient):
        """Регистрация с невалидным UUID компании"""
        payload = {
            "employee": EMPLOYEE_DATA,
            "company_id": "not-a-uuid",
            "department_id": "not-a-uuid"
        }

        response = await client.post("/api/v1/register/employee", json=payload)
        assert response.status_code == 400
        assert "Некорректный формат" in response.json()["detail"]

    @pytest.mark.asyncio
    async def test_register_employee_missing_fields(self, client: AsyncClient, registered_company_with_department):
        """Регистрация с отсутствующими обязательными полями"""
        payload = {
            "employee": {
                "full_name": "Петров Петр Петрович"
            },
            "company_id": registered_company_with_department["company_id"],
            "department_id": registered_company_with_department["department_id"]
        }

        response = await client.post("/api/v1/register/employee", json=payload)
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_register_employee_nonexistent_department(self, client: AsyncClient,
                                                            registered_company_with_department):
        """Регистрация сотрудника в несуществующем отделе"""
        payload = {
            "employee": EMPLOYEE_DATA,
            "company_id": registered_company_with_department["company_id"],
            "department_id": "00000000-0000-0000-0000-000000000000"
        }

        response = await client.post("/api/v1/register/employee", json=payload)
        assert response.status_code == 400
        assert "не найден" in response.json()["detail"]