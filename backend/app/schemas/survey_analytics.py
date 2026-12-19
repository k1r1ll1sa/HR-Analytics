import uuid
from datetime import datetime
from typing import Optional, Dict, List
from pydantic import BaseModel, ConfigDict


class CategoryScoresResponse(BaseModel):
    """Средние баллы по категориям"""
    category_averages: Dict[str, float]

    model_config = ConfigDict(from_attributes=True)


class TargetStatisticsResponse(BaseModel):
    """Статистика по конкретному сотруднику"""
    target_id: uuid.UUID
    total_sessions: int
    overall_average_score: Optional[float] = None
    category_averages: Dict[str, float]
    results_by_session: List[Dict]

    model_config = ConfigDict(from_attributes=True)


class SessionStatisticsResponse(BaseModel):
    """Общая статистика по сессии"""
    session_id: uuid.UUID
    session_title: str
    session_status: str
    total_targets_evaluated: int
    session_average_score: Optional[float] = None
    total_assignments: int
    completed_assignments: int
    completion_rate_percent: float
    category_averages: Dict[str, float]
    results: List[Dict]
    question_summaries: List[Dict] = []

    model_config = ConfigDict(from_attributes=True)


class CalculateResultsResponse(BaseModel):
    """Результат агрегации"""
    message: str
    results_count: int
    results: List[Dict]

    model_config = ConfigDict(from_attributes=True)