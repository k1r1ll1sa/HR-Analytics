import uuid
from typing import Optional
from pydantic import BaseModel, ConfigDict, field_validator


class DepartmentCreate(BaseModel):
    name: str
    description: Optional[str] = None
    parent_id: Optional[uuid.UUID] = None

    @field_validator('name')
    @classmethod
    def name_must_not_be_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Название отдела не может быть пустым")
        return v.strip()


class DepartmentUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    parent_id: Optional[uuid.UUID] = None

    @field_validator('name')
    @classmethod
    def name_must_not_be_blank(cls, v: str) -> str:
        if v is not None and not v.strip():
            raise ValueError("Название отдела не может быть пустым")
        return v.strip() if v else v


class DepartmentResponse(BaseModel):
    id: uuid.UUID
    company_id: uuid.UUID
    parent_id: Optional[uuid.UUID] = None
    name: str
    description: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class DepartmentWithChildren(DepartmentResponse):
    children: list["DepartmentWithChildren"] = []