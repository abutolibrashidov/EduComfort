-- Hand-written indexes on top of the generated schema.<dialect>.sql (same SQL for SQLite and Postgres).
-- Student data is read by student_id / group_id on almost every panel page; without these the
-- lookups scan whole tables, and deleting a user scans every table that references users.
-- One statement per line; applied by src/db/schema.js after the generated schema.

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_students_group_student ON group_students (group_id, student_id);
CREATE INDEX IF NOT EXISTS ix_group_students_student_id ON group_students (student_id);

CREATE INDEX IF NOT EXISTS ix_users_branch_id ON users (branch_id);
CREATE INDEX IF NOT EXISTS ix_users_institution_role ON users (institution_id, role);

CREATE INDEX IF NOT EXISTS ix_groups_teacher_id ON groups (teacher_id);
CREATE INDEX IF NOT EXISTS ix_groups_subject_id ON groups (subject_id);
CREATE INDEX IF NOT EXISTS ix_groups_branch_id ON groups (branch_id);
CREATE INDEX IF NOT EXISTS ix_groups_academic_year_id ON groups (academic_year_id);

CREATE INDEX IF NOT EXISTS ix_attendance_student_date ON attendance (student_id, date);
CREATE INDEX IF NOT EXISTS ix_attendance_group_date ON attendance (group_id, date);
CREATE INDEX IF NOT EXISTS ix_payments_student_date ON payments (student_id, payment_date);
CREATE INDEX IF NOT EXISTS ix_monthly_fees_group_id ON monthly_fees (group_id);
CREATE INDEX IF NOT EXISTS ix_monthly_fees_payment_id ON monthly_fees (payment_id);
CREATE INDEX IF NOT EXISTS ix_monthly_fees_student_period ON monthly_fees (student_id, year, month);

CREATE INDEX IF NOT EXISTS ix_lessons_group_id ON lessons (group_id);
CREATE INDEX IF NOT EXISTS ix_lessons_teacher_id ON lessons (teacher_id);
CREATE INDEX IF NOT EXISTS ix_materials_group_id ON materials (group_id);
CREATE INDEX IF NOT EXISTS ix_materials_teacher_id ON materials (teacher_id);

CREATE INDEX IF NOT EXISTS ix_exams_group_id ON exams (group_id);
CREATE INDEX IF NOT EXISTS ix_exams_created_by_id ON exams (created_by_id);
CREATE INDEX IF NOT EXISTS ix_exam_questions_exam_id ON exam_questions (exam_id);
CREATE INDEX IF NOT EXISTS ix_exam_submissions_exam_id ON exam_submissions (exam_id);
CREATE INDEX IF NOT EXISTS ix_exam_submissions_student_id ON exam_submissions (student_id);
CREATE INDEX IF NOT EXISTS ix_exam_answers_submission_id ON exam_answers (submission_id);
CREATE INDEX IF NOT EXISTS ix_exam_performance_detail_student_id ON exam_performance_detail (student_id);
CREATE INDEX IF NOT EXISTS ix_exam_performance_detail_submission_id ON exam_performance_detail (submission_id);

CREATE INDEX IF NOT EXISTS ix_gradebook_scores_exam_student ON gradebook_scores (exam_id, student_id);
CREATE INDEX IF NOT EXISTS ix_gradebook_scores_student_id ON gradebook_scores (student_id);
CREATE INDEX IF NOT EXISTS ix_gradebook_exams_level_id ON gradebook_exams (level_id);
CREATE INDEX IF NOT EXISTS ix_student_performance_student_id ON student_performance (student_id);

CREATE INDEX IF NOT EXISTS ix_assignment_submissions_student_id ON assignment_submissions (student_id);
CREATE INDEX IF NOT EXISTS ix_assignment_submissions_assignment_id ON assignment_submissions (assignment_id);
CREATE INDEX IF NOT EXISTS ix_workbook_submissions_student_id ON workbook_submissions (student_id);
CREATE INDEX IF NOT EXISTS ix_workbook_progress_student_id ON workbook_progress (student_id);
CREATE INDEX IF NOT EXISTS ix_workbook_performance_detail_student_id ON workbook_performance_detail (student_id);
CREATE INDEX IF NOT EXISTS ix_workbook_performance_detail_submission_id ON workbook_performance_detail (submission_id);
CREATE INDEX IF NOT EXISTS ix_student_exercise_submissions_student_id ON student_exercise_submissions (student_id);
CREATE INDEX IF NOT EXISTS ix_student_book_progress_student_id ON student_book_progress (student_id);
CREATE INDEX IF NOT EXISTS ix_student_book_answers_student_id ON student_book_answers (student_id);
CREATE INDEX IF NOT EXISTS ix_student_enrollments_student_id ON student_enrollments (student_id);
CREATE INDEX IF NOT EXISTS ix_student_lesson_progress_student_id ON student_lesson_progress (student_id);
CREATE INDEX IF NOT EXISTS ix_live_class_attendances_student_id ON live_class_attendances (student_id);

CREATE INDEX IF NOT EXISTS ix_ielts_submissions_student_id ON ielts_submissions (student_id);
CREATE INDEX IF NOT EXISTS ix_ielts_reading_answers_submission_id ON ielts_reading_answers (submission_id);
CREATE INDEX IF NOT EXISTS ix_ielts_listening_answers_submission_id ON ielts_listening_answers (submission_id);
CREATE INDEX IF NOT EXISTS ix_ielts_writing_submissions_student_id ON ielts_writing_submissions (student_id);

CREATE INDEX IF NOT EXISTS ix_leaderboard_winners_student_id ON leaderboard_winners (student_id);
CREATE INDEX IF NOT EXISTS ix_student_rating_logs_student_id ON student_rating_logs (student_id);
CREATE INDEX IF NOT EXISTS ix_user_achievements_user_id ON user_achievements (user_id);
CREATE INDEX IF NOT EXISTS ix_teacher_payments_teacher_id ON teacher_payments (teacher_id);

CREATE INDEX IF NOT EXISTS ix_conversation_participants_user_id ON conversation_participants (user_id);
CREATE INDEX IF NOT EXISTS ix_conversation_participants_conversation_id ON conversation_participants (conversation_id);
CREATE INDEX IF NOT EXISTS ix_messages_conversation_id ON messages (conversation_id);
CREATE INDEX IF NOT EXISTS ix_messages_sender_id ON messages (sender_id);
CREATE INDEX IF NOT EXISTS ix_conversations_group_id ON conversations (group_id);
CREATE INDEX IF NOT EXISTS ix_feedbacks_user_id ON feedbacks (user_id);
