import pytest
from httpx import AsyncClient
from app.core.config import settings
import jwt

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

DEPARTMENT_DATA = {
    "name": "Отдел разработки",
    "description": "Разработка ПО",
    "parent_id": None
}


class TestDepartments:
    """Тесты управления отделами"""

    @pytest.fixture
    async def authenticated_owner(self, client: AsyncClient):
        """Фикстура: регистрируем компанию и получаем токен владельца"""
        payload = {
            "company": COMPANY_DATA,
            "owner": OWNER_DATA
        }
        response = await client.post("/api/v1/register/company", json=payload)
        assert response.status_code == 201
        company_data = response.json()["company"]
        company_id = company_data["id"]

        login_payload = {
            "email": OWNER_DATA["email"],
            "password": OWNER_DATA["password"]
        }
        login_response = await client.post("/api/v1/auth/login", json=login_payload)
        assert login_response.status_code == 200
        token = login_response.json()["access_token"]

        return {
            "company_id": company_id,
            "token": token,
            "headers": {"Authorization": f"Bearer {token}"}
        }

    @pytest.fixture
    async def created_department(self, client: AsyncClient, authenticated_owner):
        """Фикстура: создаем отдел и возвращаем его данные"""
        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=DEPARTMENT_DATA,
            headers=authenticated_owner["headers"]
        )
        assert response.status_code == 201
        return response.json()


class TestCreateDepartment(TestDepartments):
    """Тесты создания отдела"""

    @pytest.mark.asyncio
    async def test_create_department_success(self, client: AsyncClient, authenticated_owner):
        """Успешное создание отдела"""
        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=DEPARTMENT_DATA,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 201
        data = response.json()

        assert data["name"] == DEPARTMENT_DATA["name"]
        assert data["description"] == DEPARTMENT_DATA["description"]
        assert data["parent_id"] == DEPARTMENT_DATA["parent_id"]
        assert "id" in data
        assert "company_id" in data

    @pytest.mark.asyncio
    async def test_create_department_without_auth(self, client: AsyncClient, authenticated_owner):
        """Создание отдела без авторизации"""
        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=DEPARTMENT_DATA
        )

        assert response.status_code == 401

    @pytest.mark.asyncio
    async def test_create_department_empty_name(self, client: AsyncClient, authenticated_owner):
        """Создание отдела с пустым названием"""
        payload = {
            "name": "   ",
            "description": "Тест",
            "parent_id": None
        }

        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=payload,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_create_department_missing_name(self, client: AsyncClient, authenticated_owner):
        """Создание отдела без названия"""
        payload = {
            "description": "Тест",
            "parent_id": None
        }

        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=payload,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_create_department_with_parent(self, client: AsyncClient, authenticated_owner, created_department):
        """Создание дочернего отдела"""
        child_dept_data = {
            "name": "Backend команда",
            "description": "Backend разработка",
            "parent_id": created_department["id"]
        }

        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=child_dept_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 201
        data = response.json()
        assert data["parent_id"] == created_department["id"]

    @pytest.mark.asyncio
    async def test_create_department_invalid_parent(self, client: AsyncClient, authenticated_owner):
        """Создание отдела с несуществующим родителем"""
        payload = {
            "name": "Тестовый отдел",
            "description": "Тест",
            "parent_id": "00000000-0000-0000-0000-000000000000"
        }

        response = await client.post(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments",
            json=payload,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 400
        assert "не найден" in response.json()["detail"]


class TestUpdateDepartment(TestDepartments):
    """Тесты обновления отдела"""

    @pytest.mark.asyncio
    async def test_update_department_success(self, client: AsyncClient, authenticated_owner, created_department):
        """Успешное обновление отдела"""
        update_data = {
            "name": "Обновленный отдел",
            "description": "Обновленное описание"
        }

        response = await client.put(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/{created_department['id']}",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()

        assert data["name"] == update_data["name"]
        assert data["description"] == update_data["description"]

    @pytest.mark.asyncio
    async def test_update_department_partial(self, client: AsyncClient, authenticated_owner, created_department):
        """Частичное обновление отдела"""
        update_data = {
            "name": "Только имя изменено"
        }

        response = await client.put(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/{created_department['id']}",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 200
        data = response.json()

        assert data["name"] == update_data["name"]
        assert data["description"] == DEPARTMENT_DATA["description"]

    @pytest.mark.asyncio
    async def test_update_department_nonexistent(self, client: AsyncClient, authenticated_owner):
        """Обновление несуществующего отдела"""
        update_data = {
            "name": "Тест"
        }

        response = await client.put(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/00000000-0000-0000-0000-000000000000",
            json=update_data,
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_update_department_without_auth(self, client: AsyncClient, authenticated_owner, created_department):
        """Обновление отдела без авторизации"""
        update_data = {
            "name": "Тест"
        }

        response = await client.put(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/{created_department['id']}",
            json=update_data
        )

        assert response.status_code == 401


class TestDeleteDepartment(TestDepartments):
    """Тесты удаления отдела"""

    @pytest.mark.asyncio
    async def test_delete_department_success(self, client: AsyncClient, authenticated_owner, created_department):
        """Успешное удаление отдела"""
        response = await client.delete(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/{created_department['id']}",
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 204

    @pytest.mark.asyncio
    async def test_delete_department_nonexistent(self, client: AsyncClient, authenticated_owner):
        """Удаление несуществующего отдела"""
        response = await client.delete(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/00000000-0000-0000-0000-000000000000",
            headers=authenticated_owner["headers"]
        )

        assert response.status_code == 400

    @pytest.mark.asyncio
    async def test_delete_department_without_auth(self, client: AsyncClient, authenticated_owner, created_department):
        """Удаление отдела без авторизации"""
        response = await client.delete(
            f"/api/v1/companies/{authenticated_owner['company_id']}/departments/{created_department['id']}"
        )

        assert response.status_code == 401