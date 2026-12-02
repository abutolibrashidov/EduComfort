"""Daily jobs for deployments without Celery Beat (a single Railway service).

When a broker is configured, Celery Beat runs these from celery_beat_schedule.py
and this scheduler stays off. Run the API with one worker process, or set
RUN_SCHEDULER=false on all but one instance, so each job fires once.
"""
import os

from apscheduler.schedulers.background import BackgroundScheduler
from loguru import logger

from app.core.celery_app import CELERY_ENABLED

_scheduler = None


def _run(task_path: str):
    module_name, task_name = task_path.rsplit(".", 1)

    def job():
        import importlib
        task = getattr(importlib.import_module(module_name), task_name)
        result = task.apply()
        if result.failed():
            logger.error(f"Scheduled job {task_path} failed: {result.result}")
    return job


def start_inprocess_scheduler():
    global _scheduler
    if CELERY_ENABLED or os.getenv("RUN_SCHEDULER", "true").lower() == "false" or _scheduler:
        return
    # Same times as the Celery Beat schedule (UTC)
    _scheduler = BackgroundScheduler(timezone="UTC")
    _scheduler.add_job(_run("app.tasks.billing.run_billing_cycle"), "cron", hour=9, minute=0, id="billing-cycle")
    _scheduler.add_job(_run("app.tasks.student_billing.run_student_billing_cycle"), "cron", hour=10, minute=0,
                       id="student-billing-cycle")
    _scheduler.add_job(_run("app.tasks.gamification.reset_rating_cycles"), "cron", day_of_week="mon", hour=0,
                       minute=0, id="rating-cycle-reset")
    _scheduler.start()
    logger.info("In-process scheduler started (no Celery broker configured)")


def stop_inprocess_scheduler():
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
