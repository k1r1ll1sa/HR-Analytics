import json
import uuid
from datetime import datetime
from typing import Dict, List
from collections import defaultdict
from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.survey import (
    SurveySession, SurveyAssignment, SurveyAnswer,
    SurveyQuestion, SurveyResult, SessionStatus, Survey, QuestionType
)


class SurveyAnalyticsService:

    @staticmethod
    async def calculate_session_results(
            db: AsyncSession,
            session_id: uuid.UUID
    ) -> List[SurveyResult]:
        """
        Агрегирует результаты опроса для всех target в сессии.
        Вызывается при завершении сессии или по запросу HR.
        """
        # Получаем сессию с вопросами
        session_stmt = (
            select(SurveySession)
            .options(selectinload(SurveySession.survey).selectinload(Survey.questions))
            .where(SurveySession.id == session_id)
        )
        session = (await db.execute(session_stmt)).scalar_one_or_none()

        if not session:
            raise ValueError("Сессия не найдена")

        if session.status != SessionStatus.completed:
            raise ValueError("Агрегация возможна только для завершённых сессий")

        # Получаем все вопросы с категориями
        questions = session.survey.questions
        question_map = {q.id: q for q in questions}

        # Получаем все назначения по сессии
        assignments_stmt = (
            select(SurveyAssignment)
            .where(SurveyAssignment.session_id == session_id)
        )
        assignments = (await db.execute(assignments_stmt)).scalars().all()

        # Группируем назначения по target_id
        targets = defaultdict(list)
        for assignment in assignments:
            targets[assignment.target_id].append(assignment)

        results = []

        # Для каждого target считаем статистику
        for target_id, target_assignments in targets.items():
            total_respondents = len(target_assignments)
            completed_assignments = [a for a in target_assignments if a.status == "completed"]
            completed_respondents = len(completed_assignments)

            if completed_respondents == 0:
                continue

            # Собираем все ответы
            all_answers = []
            for assignment in completed_assignments:
                answers_stmt = (
                    select(SurveyAnswer)
                    .where(SurveyAnswer.assignment_id == assignment.id)
                )
                answers = (await db.execute(answers_stmt)).scalars().all()
                all_answers.extend(answers)

            # Считаем общий средний балл только по шкале
            numeric_answers = []
            for answer in all_answers:
                question = question_map.get(answer.question_id)
                if (
                    answer.numeric_value is not None
                    and question
                    and question.question_type == QuestionType.slider
                ):
                    numeric_answers.append(answer.numeric_value)
            average_score = sum(numeric_answers) / len(numeric_answers) if numeric_answers else None

            # Считаем средние по категориям
            category_scores = defaultdict(list)
            for answer in all_answers:
                question = question_map.get(answer.question_id)
                if (
                    answer.numeric_value is not None
                    and question
                    and question.question_type == QuestionType.slider
                    and question.category
                ):
                    category_scores[question.category].append(answer.numeric_value)

            # Усредняем по категориям
            category_averages = {
                category: sum(scores) / len(scores)
                for category, scores in category_scores.items()
            }

            # Проверяем анонимность
            is_anonymous_safe = completed_respondents >= 3

            # Создаём или обновляем результат
            result_stmt = select(SurveyResult).where(
                and_(
                    SurveyResult.session_id == session_id,
                    SurveyResult.target_id == target_id
                )
            )
            existing_result = (await db.execute(result_stmt)).scalar_one_or_none()

            if existing_result:
                existing_result.average_score = average_score
                existing_result.total_respondents = total_respondents
                existing_result.completed_respondents = completed_respondents
                existing_result.category_scores = category_averages
                existing_result.is_anonymous_safe = is_anonymous_safe
                existing_result.calculated_at = datetime.utcnow()
                result = existing_result
            else:
                result = SurveyResult(
                    session_id=session_id,
                    target_id=target_id,
                    average_score=average_score,
                    total_respondents=total_respondents,
                    completed_respondents=completed_respondents,
                    category_scores=category_averages,
                    is_anonymous_safe=is_anonymous_safe,
                    calculated_at=datetime.utcnow()
                )
                db.add(result)

            results.append(result)

        await db.commit()

        # Возвращаем с подгруженными связями
        for result in results:
            await db.refresh(result)

        return results

    @staticmethod
    async def get_target_statistics(
            db: AsyncSession,
            target_id: uuid.UUID,
            session_id: uuid.UUID | None = None
    ) -> Dict:
        """
        Получает статистику по конкретному сотруднику.
        Если session_id не указан — возвращает по всем сессиям.
        """
        stmt = select(SurveyResult).where(SurveyResult.target_id == target_id)

        if session_id:
            stmt = stmt.where(SurveyResult.session_id == session_id)

        results = (await db.execute(stmt)).scalars().all()

        if not results:
            raise ValueError("Результаты ещё не рассчитаны")

        # Агрегируем по всем сессиям
        total_sessions = len(results)
        avg_scores = [r.average_score for r in results if r.average_score is not None]
        overall_average = sum(avg_scores) / len(avg_scores) if avg_scores else None

        # Собираем все category_scores
        all_categories = defaultdict(list)
        for result in results:
            if result.category_scores:
                for category, score in result.category_scores.items():
                    all_categories[category].append(score)

        # Усредняем по категориям
        category_averages = {
            category: sum(scores) / len(scores)
            for category, scores in all_categories.items()
        }

        return {
            "target_id": target_id,
            "total_sessions": total_sessions,
            "overall_average_score": overall_average,
            "category_averages": category_averages,
            "results_by_session": [
                {
                    "session_id": r.session_id,
                    "average_score": r.average_score,
                    "completed_respondents": r.completed_respondents,
                    "total_respondents": r.total_respondents,
                    "is_anonymous_safe": r.is_anonymous_safe,
                    "category_scores": r.category_scores,
                    "calculated_at": r.calculated_at
                }
                for r in results
            ]
        }

    @staticmethod
    async def get_session_statistics(
            db: AsyncSession,
            session_id: uuid.UUID
    ) -> Dict:
        """
        Общая статистика по сессии: сколько участников, средний балл по компании и т.д.
        """
        # Получаем сессию
        session = await db.get(SurveySession, session_id)
        if not session:
            raise ValueError("Сессия не найдена")

        # Получаем все результаты по сессии
        results_stmt = select(SurveyResult).where(SurveyResult.session_id == session_id)
        results = (await db.execute(results_stmt)).scalars().all()

        if not results:
            raise ValueError("Результаты ещё не рассчитаны")

        # Считаем общую статистику
        total_targets = len(results)
        avg_scores = [r.average_score for r in results if r.average_score is not None]
        session_average = sum(avg_scores) / len(avg_scores) if avg_scores else None

        total_assignments = sum(r.total_respondents for r in results)
        completed_assignments = sum(r.completed_respondents for r in results)
        completion_rate = (completed_assignments / total_assignments * 100) if total_assignments > 0 else 0

        # Собираем категории
        all_categories = defaultdict(list)
        for result in results:
            if result.category_scores:
                for category, score in result.category_scores.items():
                    all_categories[category].append(score)

        category_averages = {
            category: sum(scores) / len(scores)
            for category, scores in all_categories.items()
        }

        question_summaries = await SurveyAnalyticsService._session_question_summaries(
            db, session
        )

        return {
            "session_id": session_id,
            "session_title": session.title,
            "session_status": session.status,
            "total_targets_evaluated": total_targets,
            "session_average_score": session_average,
            "total_assignments": total_assignments,
            "completed_assignments": completed_assignments,
            "completion_rate_percent": round(completion_rate, 2),
            "category_averages": category_averages,
            "results": [
                {
                    "target_id": r.target_id,
                    "average_score": r.average_score,
                    "completed_respondents": r.completed_respondents,
                    "is_anonymous_safe": r.is_anonymous_safe
                }
                for r in results
            ],
            "question_summaries": question_summaries,
        }

    @staticmethod
    async def _session_question_summaries(
            db: AsyncSession,
            session: SurveySession,
    ) -> List[Dict]:
        survey_stmt = (
            select(Survey)
            .options(selectinload(Survey.questions))
            .where(Survey.id == session.survey_id)
        )
        survey = (await db.execute(survey_stmt)).scalar_one_or_none()
        if not survey:
            return []

        assignments_stmt = select(SurveyAssignment).where(
            SurveyAssignment.session_id == session.id,
            SurveyAssignment.status == "completed",
        )
        assignments = (await db.execute(assignments_stmt)).scalars().all()
        assignment_map = {assignment.id: assignment for assignment in assignments}

        answers = []
        if assignment_map:
            answers_stmt = select(SurveyAnswer).where(
                SurveyAnswer.assignment_id.in_(list(assignment_map.keys()))
            )
            answers = (await db.execute(answers_stmt)).scalars().all()

        answers_by_question = defaultdict(list)
        for answer in answers:
            answers_by_question[answer.question_id].append(answer)

        summaries = []
        questions = sorted(
            survey.questions,
            key=lambda question: question.order_index if question.order_index is not None else 0,
        )
        for question in questions:
            question_answers = answers_by_question.get(question.id, [])
            options = question.options_json or []
            option_counts = [0] * len(options)
            comments = []
            slider_scores = []

            for answer in question_answers:
                assignment = assignment_map.get(answer.assignment_id)
                if question.question_type == QuestionType.slider and answer.numeric_value is not None:
                    slider_scores.append(answer.numeric_value)
                elif question.question_type == QuestionType.radio and answer.numeric_value is not None:
                    index = int(answer.numeric_value)
                    if 0 <= index < len(option_counts):
                        option_counts[index] += 1
                elif question.question_type == QuestionType.checkbox:
                    selected = []
                    if answer.text_value:
                        try:
                            parsed = json.loads(answer.text_value)
                            if isinstance(parsed, list):
                                selected = parsed
                        except json.JSONDecodeError:
                            selected = []
                    for item in selected:
                        try:
                            index = int(item)
                        except (TypeError, ValueError):
                            continue
                        if 0 <= index < len(option_counts):
                            option_counts[index] += 1
                elif question.question_type == QuestionType.text and answer.text_value:
                    comments.append({
                        "target_id": assignment.target_id if assignment else None,
                        "text": answer.text_value,
                    })

            answered_count = len(question_answers)
            summaries.append({
                "question_id": question.id,
                "question_text": question.question_text,
                "question_type": question.question_type.value if question.question_type else None,
                "category": question.category,
                "order_index": question.order_index,
                "answered_count": answered_count,
                "average_score": (
                    sum(slider_scores) / len(slider_scores) if slider_scores else None
                ),
                "options": [
                    {
                        "label": label,
                        "count": option_counts[index],
                        "percent": (
                            round(option_counts[index] / answered_count * 100, 1)
                            if answered_count
                            else 0
                        ),
                    }
                    for index, label in enumerate(options)
                ],
                "comments": comments,
            })

        return summaries