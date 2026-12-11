import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user, check_owner_or_hr
from app.models.user import User
from app.services.survey_analytics import SurveyAnalyticsService
from app.schemas.survey_analytics import (
    TargetStatisticsResponse,
    SessionStatisticsResponse,
    CalculateResultsResponse
)

router = APIRouter(prefix="/companies/{company_id}/surveys/analytics", tags=["Аналитика опросов"])


@router.post("/sessions/{session_id}/calculate", response_model=CalculateResultsResponse)
async def calculate_session_results(
    company_id: uuid.UUID,
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(check_owner_or_hr)
):
    """
    Запустить агрегацию результатов по сессии.
    Вызывается HR после завершения сессии.
    """
    try:
        results = await SurveyAnalyticsService.calculate_session_results(db, session_id)
        return CalculateResultsResponse(
            message=f"Результаты успешно рассчитаны для {len(results)} сотрудников",
            results_count=len(results),
            results=[
                {
                    "target_id": r.target_id,
                    "average_score": r.average_score,
                    "completed_respondents": r.completed_respondents,
                    "is_anonymous_safe": r.is_anonymous_safe
                }
                for r in results
            ]
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/targets/{target_id}", response_model=TargetStatisticsResponse)
async def get_target_statistics(
    company_id: uuid.UUID,
    target_id: uuid.UUID,
    session_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(check_owner_or_hr)
):
    """
    Получить статистику по конкретному сотруднику.
    Опционально можно фильтровать по session_id.
    """
    try:
        stats = await SurveyAnalyticsService.get_target_statistics(
            db, target_id, session_id
        )
        return stats
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/sessions/{session_id}", response_model=SessionStatisticsResponse)
async def get_session_statistics(
    company_id: uuid.UUID,
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(check_owner_or_hr)
):
    """Получить общую статистику по сессии."""
    try:
        stats = await SurveyAnalyticsService.get_session_statistics(db, session_id)
        return stats
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))