DO $$ BEGIN CREATE TYPE subscriptionplan AS ENUM ('small', 'medium', 'large', 'enterprise'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE subscriptionstatus AS ENUM ('active', 'expired', 'cancelled', 'trial'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE grouplevel AS ENUM ('BEGINNER', 'ELEMENTARY', 'PRE_INTERMEDIATE', 'INTERMEDIATE', 'UPPER_INTERMEDIATE', 'ADVANCED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE groupstatus AS ENUM ('UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE ieltsexamtype AS ENUM ('reading', 'listening', 'writing', 'full'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE coursetype AS ENUM ('self_paced', 'live', 'hybrid'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE coursedifficultylevel AS ENUM ('beginner', 'intermediate', 'advanced'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE coursestatus AS ENUM ('draft', 'active', 'completed', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE workbookstatus AS ENUM ('draft', 'published', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE attendancestatus AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE conversationtype AS ENUM ('PRIVATE', 'GROUP'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE daily_attendance_status AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE daily_attendance_status ADD VALUE IF NOT EXISTS 'LATE'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE examstatus AS ENUM ('draft', 'published', 'in_progress', 'completed', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE ieltssubmissionstatus AS ENUM ('in_progress', 'submitted', 'reading_graded', 'listening_graded', 'writing_graded', 'fully_graded'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE enrollmentstatus AS ENUM ('active', 'completed', 'dropped', 'suspended'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE dayofweek AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE workbooksubmissionstatus AS ENUM ('not_started', 'in_progress', 'submitted', 'graded'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE assignmentstatus AS ENUM ('not_started', 'in_progress', 'submitted', 'graded', 'missing'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE questiontype AS ENUM ('multiple_choice', 'true_false', 'short_answer', 'essay', 'gap_filling', 'matching', 'ordering', 'diagram_labeling'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE submissionstatus AS ENUM ('in_progress', 'submitted', 'graded', 'reviewed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE ieltsquestiontype AS ENUM ('mcq', 'tf', 'matching', 'fill_gap', 'short_answer'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;


CREATE TABLE IF NOT EXISTS shop_items (
	id SERIAL NOT NULL,
	institution_id INTEGER NOT NULL,
	name VARCHAR(200) NOT NULL,
	description TEXT,
	image_url VARCHAR(1000),
	price_coins INTEGER NOT NULL,
	stock INTEGER,
	is_active BOOLEAN DEFAULT true,
	created_by INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	updated_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
	FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_shop_items_institution_id ON shop_items (institution_id);
CREATE INDEX IF NOT EXISTS ix_shop_items_id ON shop_items (id);

CREATE TABLE IF NOT EXISTS shop_orders (
	id SERIAL NOT NULL,
	institution_id INTEGER NOT NULL,
	item_id INTEGER NOT NULL,
	student_id INTEGER NOT NULL,
	price_coins INTEGER NOT NULL,
	status VARCHAR(30) DEFAULT 'pending',
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE,
	FOREIGN KEY(item_id) REFERENCES shop_items (id) ON DELETE CASCADE,
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_shop_orders_institution_id ON shop_orders (institution_id);
CREATE INDEX IF NOT EXISTS ix_shop_orders_student_id ON shop_orders (student_id);
CREATE INDEX IF NOT EXISTS ix_shop_orders_item_id ON shop_orders (item_id);
CREATE INDEX IF NOT EXISTS ix_shop_orders_id ON shop_orders (id);
CREATE TABLE IF NOT EXISTS achievements (
	id SERIAL NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	description VARCHAR(255), 
	icon VARCHAR(50), 
	xp_reward INTEGER, 
	requirement_type VARCHAR(50), 
	requirement_value INTEGER, 
	PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS ix_achievements_id ON achievements (id);

CREATE TABLE IF NOT EXISTS institutions (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	subdomain VARCHAR(100) NOT NULL, 
	contact_email VARCHAR(255), 
	contact_phone VARCHAR(20), 
	address TEXT, 
	description TEXT, 
	institution_type VARCHAR(50) NOT NULL, 
	grading_system VARCHAR(20), 
	logo_url VARCHAR(500), 
	brand_name VARCHAR(200), 
	primary_color VARCHAR(7), 
	secondary_color VARCHAR(7), 
	slogan VARCHAR(255), 
	subscription_tier VARCHAR(50), 
	commission_rate FLOAT, 
	ai_credits_balance FLOAT, 
	is_active BOOLEAN, 
	default_monthly_fee FLOAT, 
	payment_card_number VARCHAR(32), 
	payment_card_holder VARCHAR(120), 
	shop_enabled BOOLEAN DEFAULT false,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_institutions_subdomain ON institutions (subdomain);

CREATE INDEX IF NOT EXISTS ix_institutions_is_active ON institutions (is_active);

CREATE INDEX IF NOT EXISTS ix_institutions_id ON institutions (id);

CREATE INDEX IF NOT EXISTS ix_institutions_name ON institutions (name);

CREATE TABLE IF NOT EXISTS learning_levels (
	id SERIAL NOT NULL, 
	name VARCHAR(255) NOT NULL, 
	description TEXT, 
	sequence_order INTEGER, 
	is_active BOOLEAN, 
	PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS ix_learning_levels_sequence_order ON learning_levels (sequence_order);

CREATE INDEX IF NOT EXISTS ix_learning_levels_id ON learning_levels (id);

CREATE TABLE IF NOT EXISTS phone_verifications (
	id SERIAL NOT NULL, 
	phone_number VARCHAR(20) NOT NULL, 
	code_hash VARCHAR(64) NOT NULL, 
	attempts INTEGER NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	verified_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS ix_phone_verifications_phone_number ON phone_verifications (phone_number);

CREATE INDEX IF NOT EXISTS ix_phone_verifications_id ON phone_verifications (id);

CREATE TABLE IF NOT EXISTS platform_settings (
	id SERIAL NOT NULL, 
	key VARCHAR(100) NOT NULL, 
	value JSON NOT NULL, 
	description VARCHAR(255), 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_platform_settings_key ON platform_settings (key);

CREATE INDEX IF NOT EXISTS ix_platform_settings_id ON platform_settings (id);

CREATE TABLE IF NOT EXISTS rating_cycles (
	id SERIAL NOT NULL, 
	start_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	end_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	is_processed INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS ix_rating_cycles_id ON rating_cycles (id);

CREATE TABLE IF NOT EXISTS waitlist_entries (
	id SERIAL NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	source VARCHAR(50) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_waitlist_entries_email ON waitlist_entries (email);

CREATE INDEX IF NOT EXISTS ix_waitlist_entries_id ON waitlist_entries (id);

CREATE TABLE IF NOT EXISTS academic_years (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(50) NOT NULL, 
	start_date DATE NOT NULL, 
	end_date DATE NOT NULL, 
	is_active BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_academic_years_id ON academic_years (id);

CREATE INDEX IF NOT EXISTS ix_academic_years_institution_id ON academic_years (institution_id);

CREATE TABLE IF NOT EXISTS branches (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	address VARCHAR(255), 
	phone_number VARCHAR(20), 
	description TEXT, 
	is_active BOOLEAN, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_institution_branch_name UNIQUE (institution_id, name), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_branches_institution_id ON branches (institution_id);

CREATE INDEX IF NOT EXISTS ix_branches_id ON branches (id);

CREATE TABLE IF NOT EXISTS grade_levels (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	sequence INTEGER NOT NULL, 
	monthly_fee FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_grade_levels_institution_id ON grade_levels (institution_id);

CREATE INDEX IF NOT EXISTS ix_grade_levels_id ON grade_levels (id);

CREATE TABLE IF NOT EXISTS institution_subscriptions (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	plan subscriptionplan, 
	status subscriptionstatus, 
	start_date TIMESTAMP WITHOUT TIME ZONE, 
	end_date TIMESTAMP WITHOUT TIME ZONE, 
	next_billing_date TIMESTAMP WITHOUT TIME ZONE, 
	monthly_price FLOAT, 
	contact_phone VARCHAR(20), 
	last_notified_at TIMESTAMP WITHOUT TIME ZONE, 
	payment_received_at TIMESTAMP WITHOUT TIME ZONE, 
	blocked_at TIMESTAMP WITHOUT TIME ZONE, 
	auto_renew BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	UNIQUE (institution_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_institution_subscriptions_id ON institution_subscriptions (id);

CREATE TABLE IF NOT EXISTS learning_modules (
	id SERIAL NOT NULL, 
	level_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	sequence_order INTEGER, 
	is_active BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(level_id) REFERENCES learning_levels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_learning_modules_id ON learning_modules (id);

CREATE INDEX IF NOT EXISTS ix_learning_modules_level_id ON learning_modules (level_id);

CREATE TABLE IF NOT EXISTS platform_notifications (
	id SERIAL NOT NULL, 
	title VARCHAR NOT NULL, 
	message TEXT NOT NULL, 
	notification_type VARCHAR, 
	is_read BOOLEAN, 
	related_institution_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(related_institution_id) REFERENCES institutions (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_platform_notifications_id ON platform_notifications (id);

CREATE TABLE IF NOT EXISTS subjects (
	id SERIAL NOT NULL, 
	institution_id INTEGER, 
	code VARCHAR(50), 
	color VARCHAR(20), 
	name VARCHAR(100) NOT NULL, 
	name_uz VARCHAR(100), 
	name_ru VARCHAR(100), 
	description TEXT, 
	is_active BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id)
);

CREATE INDEX IF NOT EXISTS ix_subjects_institution_id ON subjects (institution_id);

CREATE INDEX IF NOT EXISTS ix_subjects_code ON subjects (code);

CREATE INDEX IF NOT EXISTS ix_subjects_id ON subjects (id);

CREATE TABLE IF NOT EXISTS courses (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	description TEXT, 
	course_code VARCHAR(50) NOT NULL, 
	level VARCHAR(50), 
	category VARCHAR(100), 
	branch_id INTEGER NOT NULL, 
	duration_weeks INTEGER, 
	max_students INTEGER, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_institution_course_code UNIQUE (institution_id, course_code), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(branch_id) REFERENCES branches (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_courses_id ON courses (id);

CREATE INDEX IF NOT EXISTS ix_courses_name ON courses (name);

CREATE INDEX IF NOT EXISTS ix_courses_institution_id ON courses (institution_id);

CREATE INDEX IF NOT EXISTS ix_courses_course_code ON courses (course_code);

CREATE INDEX IF NOT EXISTS ix_courses_is_active ON courses (is_active);

CREATE TABLE IF NOT EXISTS learning_lessons (
	id SERIAL NOT NULL, 
	module_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	content TEXT, 
	sequence_order INTEGER, 
	xp_reward INTEGER, 
	is_active BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(module_id) REFERENCES learning_modules (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_learning_lessons_id ON learning_lessons (id);

CREATE INDEX IF NOT EXISTS ix_learning_lessons_module_id ON learning_lessons (module_id);

CREATE TABLE IF NOT EXISTS terms (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	academic_year_id INTEGER NOT NULL, 
	name VARCHAR(50) NOT NULL, 
	sequence INTEGER NOT NULL, 
	start_date DATE NOT NULL, 
	end_date DATE NOT NULL, 
	is_active BOOLEAN, 
	is_closed BOOLEAN DEFAULT false, 
	closed_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(academic_year_id) REFERENCES academic_years (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_terms_academic_year_id ON terms (academic_year_id);

CREATE INDEX IF NOT EXISTS ix_terms_id ON terms (id);

CREATE INDEX IF NOT EXISTS ix_terms_institution_id ON terms (institution_id);

CREATE TABLE IF NOT EXISTS users (
	id SERIAL NOT NULL, 
	first_name VARCHAR(100) NOT NULL, 
	last_name VARCHAR(100), 
	phone_number VARCHAR(20) NOT NULL, 
	parent_phone_number VARCHAR(20), 
	parent_name VARCHAR(100), 
	parent_telegram_chat_id VARCHAR(50), 
	address VARCHAR(255), 
	bio VARCHAR(500), 
	employee_id VARCHAR(50), 
	department VARCHAR(100), 
	status VARCHAR(20), 
	email VARCHAR(255), 
	password_hash VARCHAR(255) NOT NULL, 
	role VARCHAR(50) NOT NULL, 
	is_super_admin BOOLEAN, 
	is_platform_admin BOOLEAN, 
	user_type VARCHAR(20) NOT NULL, 
	institution_id INTEGER, 
	branch_id INTEGER, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	next_payment_date TIMESTAMP WITH TIME ZONE, 
	monthly_fee INTEGER, 
	xp INTEGER, 
	coins INTEGER DEFAULT 0,
	level INTEGER, 
	streak_days INTEGER, 
	last_activity_date TIMESTAMP WITH TIME ZONE, 
	profile_views INTEGER, 
	avatar VARCHAR(255), 
	student_token VARCHAR(20), 
	access_code VARCHAR(20), 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(branch_id) REFERENCES branches (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_users_student_token ON users (student_token);

CREATE UNIQUE INDEX IF NOT EXISTS ix_users_phone_number ON users (phone_number);

CREATE UNIQUE INDEX IF NOT EXISTS ix_users_access_code ON users (access_code);

CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);

CREATE INDEX IF NOT EXISTS ix_users_id ON users (id);

CREATE INDEX IF NOT EXISTS ix_users_is_platform_admin ON users (is_platform_admin);

CREATE INDEX IF NOT EXISTS ix_users_user_type ON users (user_type);

CREATE INDEX IF NOT EXISTS ix_users_institution_id ON users (institution_id);

CREATE TABLE IF NOT EXISTS announcements (
	id SERIAL NOT NULL, 
	institution_id INTEGER, 
	title VARCHAR NOT NULL, 
	content TEXT NOT NULL, 
	author_id INTEGER, 
	target_audience VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_announcements_id ON announcements (id);

CREATE INDEX IF NOT EXISTS ix_announcements_institution_id ON announcements (institution_id);

CREATE TABLE IF NOT EXISTS audit_logs (
	id SERIAL NOT NULL, 
	action VARCHAR(50) NOT NULL, 
	user_id INTEGER, 
	actor_id INTEGER, 
	institution_id INTEGER, 
	ip VARCHAR(64), 
	user_agent VARCHAR(255), 
	details JSON, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_audit_logs_user_id ON audit_logs (user_id);

CREATE INDEX IF NOT EXISTS ix_audit_logs_id ON audit_logs (id);

CREATE INDEX IF NOT EXISTS ix_audit_logs_institution_id ON audit_logs (institution_id);

CREATE INDEX IF NOT EXISTS ix_audit_logs_action ON audit_logs (action);

CREATE INDEX IF NOT EXISTS ix_audit_logs_created_at ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS books (
	id SERIAL NOT NULL, 
	title VARCHAR(500) NOT NULL, 
	author VARCHAR(255), 
	isbn VARCHAR(20), 
	publisher VARCHAR(255), 
	publication_year INTEGER, 
	subject VARCHAR(100), 
	grade_level VARCHAR(50), 
	language VARCHAR(50), 
	file_path VARCHAR(1000) NOT NULL, 
	file_type VARCHAR(20) NOT NULL, 
	file_size_bytes INTEGER, 
	total_pages INTEGER, 
	file_hash VARCHAR(64), 
	processing_status VARCHAR(50), 
	ai_processing_job_id VARCHAR(255), 
	ai_model_used VARCHAR(100), 
	ai_processing_cost FLOAT, 
	ai_processed_at TIMESTAMP WITHOUT TIME ZONE, 
	overall_confidence FLOAT, 
	ocr_confidence FLOAT, 
	extraction_quality VARCHAR(50), 
	needs_manual_review BOOLEAN, 
	reviewed_by_user_id INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	review_notes TEXT, 
	is_published BOOLEAN, 
	book_metadata JSON, 
	institution_id INTEGER, 
	uploaded_by_user_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(reviewed_by_user_id) REFERENCES users (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(uploaded_by_user_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS idx_books_published ON books (is_published);

CREATE INDEX IF NOT EXISTS idx_books_subject ON books (subject);

CREATE INDEX IF NOT EXISTS ix_books_id ON books (id);

CREATE INDEX IF NOT EXISTS ix_books_file_hash ON books (file_hash);

CREATE INDEX IF NOT EXISTS idx_books_institution ON books (institution_id);

CREATE INDEX IF NOT EXISTS ix_books_is_published ON books (is_published);

CREATE INDEX IF NOT EXISTS ix_books_processing_status ON books (processing_status);

CREATE INDEX IF NOT EXISTS ix_books_needs_manual_review ON books (needs_manual_review);

CREATE INDEX IF NOT EXISTS idx_books_status ON books (processing_status);

CREATE TABLE IF NOT EXISTS expenses (
	id SERIAL NOT NULL, 
	category VARCHAR(50) NOT NULL, 
	amount FLOAT NOT NULL, 
	description VARCHAR(255), 
	date TIMESTAMP WITHOUT TIME ZONE, 
	recipient_id INTEGER, 
	institution_id INTEGER, 
	created_by_id INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(recipient_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_expenses_id ON expenses (id);

CREATE TABLE IF NOT EXISTS feedbacks (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	content TEXT NOT NULL, 
	type VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_feedbacks_id ON feedbacks (id);

CREATE TABLE IF NOT EXISTS groups (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	subject_id INTEGER, 
	teacher_id INTEGER, 
	branch_id INTEGER, 
	level grouplevel, 
	status groupstatus NOT NULL, 
	current_students INTEGER, 
	max_students INTEGER, 
	monthly_fee FLOAT, 
	academic_year_id INTEGER, 
	days_of_week VARCHAR(50), 
	start_time TIME WITHOUT TIME ZONE, 
	end_time TIME WITHOUT TIME ZONE, 
	start_date DATE, 
	end_date DATE, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id), 
	FOREIGN KEY(academic_year_id) REFERENCES academic_years (id)
);

CREATE INDEX IF NOT EXISTS ix_groups_institution_id ON groups (institution_id);

CREATE INDEX IF NOT EXISTS ix_groups_id ON groups (id);

CREATE TABLE IF NOT EXISTS ielts_exams (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	exam_type ieltsexamtype, 
	subject_id INTEGER, 
	created_by_id INTEGER NOT NULL, 
	duration_minutes INTEGER, 
	total_band_score FLOAT, 
	passing_band_score FLOAT, 
	status VARCHAR(50), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	published_at TIMESTAMP WITHOUT TIME ZONE, 
	start_date TIMESTAMP WITHOUT TIME ZONE, 
	end_date TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id), 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_exams_id ON ielts_exams (id);

CREATE TABLE IF NOT EXISTS interactive_workbooks (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	subject_id INTEGER NOT NULL, 
	created_by_id INTEGER NOT NULL, 
	level VARCHAR(50), 
	book_type VARCHAR(50), 
	total_exercises INTEGER, 
	status VARCHAR(20), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	published_at TIMESTAMP WITHOUT TIME ZONE, 
	extracted_text TEXT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id), 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_interactive_workbooks_id ON interactive_workbooks (id);

CREATE INDEX IF NOT EXISTS ix_interactive_workbooks_institution_id ON interactive_workbooks (institution_id);

CREATE TABLE IF NOT EXISTS learning_certificates (
	id BIGSERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	level_id INTEGER NOT NULL, 
	certificate_url VARCHAR(500), 
	issued_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(level_id) REFERENCES learning_levels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_learning_certificates_user_id ON learning_certificates (user_id);

CREATE INDEX IF NOT EXISTS ix_learning_certificates_id ON learning_certificates (id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_learning_cert_user_level ON learning_certificates (user_id, level_id);

CREATE INDEX IF NOT EXISTS ix_learning_certificates_level_id ON learning_certificates (level_id);

CREATE TABLE IF NOT EXISTS learning_exam_results (
	id BIGSERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	level_id INTEGER, 
	module_id INTEGER, 
	exam_type VARCHAR(50) NOT NULL, 
	score FLOAT NOT NULL, 
	passed BOOLEAN, 
	taken_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(level_id) REFERENCES learning_levels (id) ON DELETE CASCADE, 
	FOREIGN KEY(module_id) REFERENCES learning_modules (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_learning_exam_results_user_id ON learning_exam_results (user_id);

CREATE INDEX IF NOT EXISTS ix_learning_exam_results_level_id ON learning_exam_results (level_id);

CREATE INDEX IF NOT EXISTS ix_learning_exam_results_exam_type ON learning_exam_results (exam_type);

CREATE INDEX IF NOT EXISTS ix_learning_exam_results_module_id ON learning_exam_results (module_id);

CREATE INDEX IF NOT EXISTS ix_learning_exam_results_id ON learning_exam_results (id);

CREATE TABLE IF NOT EXISTS learning_lesson_progress (
	id BIGSERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	lesson_id INTEGER NOT NULL, 
	is_completed BOOLEAN, 
	score FLOAT, 
	time_spent_seconds INTEGER, 
	started_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	completed_at TIMESTAMP WITH TIME ZONE, 
	last_accessed_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(lesson_id) REFERENCES learning_lessons (id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_learning_lesson_prog_user_lesson ON learning_lesson_progress (user_id, lesson_id);

CREATE INDEX IF NOT EXISTS ix_learning_lesson_progress_is_completed ON learning_lesson_progress (is_completed);

CREATE INDEX IF NOT EXISTS ix_learning_lesson_progress_id ON learning_lesson_progress (id);

CREATE INDEX IF NOT EXISTS ix_learning_lesson_progress_user_id ON learning_lesson_progress (user_id);

CREATE INDEX IF NOT EXISTS ix_learning_lesson_progress_lesson_id ON learning_lesson_progress (lesson_id);

CREATE TABLE IF NOT EXISTS online_courses (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	subject_id INTEGER, 
	instructor_id INTEGER NOT NULL, 
	course_type coursetype, 
	difficulty_level coursedifficultylevel, 
	status coursestatus, 
	duration_weeks INTEGER, 
	start_date TIMESTAMP WITHOUT TIME ZONE, 
	end_date TIMESTAMP WITHOUT TIME ZONE, 
	max_students INTEGER, 
	enrolled_count INTEGER, 
	is_paid BOOLEAN, 
	price FLOAT, 
	currency VARCHAR(10), 
	image_url VARCHAR(500), 
	language VARCHAR(50), 
	prerequisites TEXT, 
	learning_outcomes TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	published_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id), 
	FOREIGN KEY(instructor_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_online_courses_id ON online_courses (id);

CREATE TABLE IF NOT EXISTS parent_students (
	id SERIAL NOT NULL, 
	parent_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	relationship_type VARCHAR(50), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(parent_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_parent_students_id ON parent_students (id);

CREATE INDEX IF NOT EXISTS ix_parent_students_student_id ON parent_students (student_id);

CREATE INDEX IF NOT EXISTS ix_parent_students_parent_id ON parent_students (parent_id);

CREATE TABLE IF NOT EXISTS payments (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	amount FLOAT NOT NULL, 
	commission_amount FLOAT, 
	payment_method VARCHAR NOT NULL, 
	payment_date DATE NOT NULL, 
	status VARCHAR, 
	description VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_payments_id ON payments (id);

CREATE TABLE IF NOT EXISTS payment_receipts (
	id SERIAL NOT NULL, 
	institution_id INTEGER, 
	student_id INTEGER NOT NULL, 
	chat_id VARCHAR(50), 
	amount FLOAT, 
	telegram_file_id VARCHAR(255), 
	file_type VARCHAR(50), 
	status VARCHAR(20) NOT NULL, 
	reject_reason VARCHAR(255), 
	reviewed_by_id INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	payment_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_payment_receipts_id ON payment_receipts (id);

CREATE INDEX IF NOT EXISTS ix_payment_receipts_institution_status ON payment_receipts (institution_id, status);

CREATE INDEX IF NOT EXISTS ix_payment_receipts_student_id ON payment_receipts (student_id);

CREATE TABLE IF NOT EXISTS posts (
	id SERIAL NOT NULL, 
	content TEXT NOT NULL, 
	image_url VARCHAR(500), 
	author_id INTEGER NOT NULL, 
	institution_id INTEGER, 
	likes_count INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_posts_id ON posts (id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	token_hash VARCHAR(64) NOT NULL, 
	family VARCHAR(32) NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	revoked_at TIMESTAMP WITH TIME ZONE, 
	user_agent VARCHAR(255), 
	ip VARCHAR(64), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_refresh_tokens_family ON refresh_tokens (family);

CREATE UNIQUE INDEX IF NOT EXISTS ix_refresh_tokens_token_hash ON refresh_tokens (token_hash);

CREATE INDEX IF NOT EXISTS ix_refresh_tokens_user_id ON refresh_tokens (user_id);

CREATE INDEX IF NOT EXISTS ix_refresh_tokens_id ON refresh_tokens (id);

CREATE TABLE IF NOT EXISTS school_classes (
	id SERIAL NOT NULL, 
	name VARCHAR(50) NOT NULL, 
	max_students INTEGER, 
	status VARCHAR(50), 
	institution_id INTEGER NOT NULL, 
	academic_year_id INTEGER NOT NULL, 
	grade_level_id INTEGER NOT NULL, 
	homeroom_teacher_id INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT uix_school_class_name_per_year UNIQUE (institution_id, academic_year_id, name), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(academic_year_id) REFERENCES academic_years (id) ON DELETE CASCADE, 
	FOREIGN KEY(grade_level_id) REFERENCES grade_levels (id) ON DELETE CASCADE, 
	FOREIGN KEY(homeroom_teacher_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_school_classes_institution_id ON school_classes (institution_id);

CREATE INDEX IF NOT EXISTS ix_school_classes_id ON school_classes (id);

CREATE INDEX IF NOT EXISTS ix_school_classes_grade_level_id ON school_classes (grade_level_id);

CREATE INDEX IF NOT EXISTS ix_school_classes_name ON school_classes (name);

CREATE INDEX IF NOT EXISTS ix_school_classes_academic_year_id ON school_classes (academic_year_id);

CREATE TABLE IF NOT EXISTS student_performance (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	total_exams_taken INTEGER, 
	exams_passed INTEGER, 
	exams_failed INTEGER, 
	average_exam_score FLOAT, 
	best_exam_score FLOAT, 
	worst_exam_score FLOAT, 
	total_workbooks_completed INTEGER, 
	average_workbook_score FLOAT, 
	best_workbook_score FLOAT, 
	worst_workbook_score FLOAT, 
	overall_percentage FLOAT, 
	grade VARCHAR(5), 
	score_trend VARCHAR(50), 
	last_score FLOAT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	last_assessed_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id)
);

CREATE INDEX IF NOT EXISTS ix_student_performance_id ON student_performance (id);

CREATE TABLE IF NOT EXISTS teacher_awards (
	id SERIAL NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	cycle_id INTEGER NOT NULL, 
	award_title VARCHAR(255) NOT NULL, 
	award_date TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	certificate_url VARCHAR(255), 
	PRIMARY KEY (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(cycle_id) REFERENCES rating_cycles (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_teacher_awards_id ON teacher_awards (id);

CREATE TABLE IF NOT EXISTS teacher_payments (
	id SERIAL NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	amount FLOAT NOT NULL, 
	payment_date DATE NOT NULL, 
	status VARCHAR, 
	description VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	created_by_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id), 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_teacher_payments_id ON teacher_payments (id);

CREATE TABLE IF NOT EXISTS teacher_ratings (
	id SERIAL NOT NULL, 
	rater_id INTEGER NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	rating INTEGER NOT NULL, 
	comment TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(rater_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(teacher_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_teacher_ratings_id ON teacher_ratings (id);

CREATE TABLE IF NOT EXISTS teacher_subjects (
	teacher_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	PRIMARY KEY (teacher_id, subject_id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_achievements (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	achievement_id INTEGER NOT NULL, 
	earned_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(achievement_id) REFERENCES achievements (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_user_achievements_id ON user_achievements (id);

CREATE TABLE IF NOT EXISTS user_follows (
	id SERIAL NOT NULL, 
	follower_id INTEGER NOT NULL, 
	followed_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(follower_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(followed_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_user_follows_id ON user_follows (id);

CREATE TABLE IF NOT EXISTS workbooks (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	subject_id INTEGER NOT NULL, 
	created_by_id INTEGER NOT NULL, 
	file_path VARCHAR(500) NOT NULL, 
	file_name VARCHAR(255), 
	file_type VARCHAR(50), 
	file_size INTEGER, 
	level VARCHAR(50), 
	total_tasks INTEGER, 
	max_points FLOAT, 
	status workbookstatus, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	published_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id), 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_workbooks_id ON workbooks (id);

CREATE TABLE IF NOT EXISTS ai_processing_logs (
	id SERIAL NOT NULL, 
	book_id INTEGER, 
	job_id VARCHAR(255) NOT NULL, 
	operation_type VARCHAR(50) NOT NULL, 
	ai_model VARCHAR(100) NOT NULL, 
	input_data JSON, 
	output_data JSON, 
	tokens_used INTEGER, 
	processing_time_ms INTEGER, 
	cost_usd FLOAT, 
	confidence_score FLOAT, 
	error_count INTEGER, 
	warning_count INTEGER, 
	status VARCHAR(50), 
	error_message TEXT, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ai_logs_book ON ai_processing_logs (book_id);

CREATE INDEX IF NOT EXISTS ix_ai_processing_logs_job_id ON ai_processing_logs (job_id);

CREATE INDEX IF NOT EXISTS ix_ai_processing_logs_book_id ON ai_processing_logs (book_id);

CREATE INDEX IF NOT EXISTS ix_ai_processing_logs_id ON ai_processing_logs (id);

CREATE INDEX IF NOT EXISTS idx_ai_logs_job ON ai_processing_logs (job_id);

CREATE INDEX IF NOT EXISTS ix_ai_processing_logs_status ON ai_processing_logs (status);

CREATE INDEX IF NOT EXISTS idx_ai_logs_status ON ai_processing_logs (status);

CREATE INDEX IF NOT EXISTS idx_ai_logs_timestamp ON ai_processing_logs (created_at);

CREATE TABLE IF NOT EXISTS attendance (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	date DATE NOT NULL, 
	status attendancestatus NOT NULL, 
	remarks VARCHAR(255), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_attendance_id ON attendance (id);

CREATE INDEX IF NOT EXISTS ix_attendance_date ON attendance (date);

CREATE TABLE IF NOT EXISTS comments (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	content TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_comments_id ON comments (id);

CREATE TABLE IF NOT EXISTS conversations (
	id SERIAL NOT NULL, 
	type conversationtype NOT NULL, 
	group_id INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_conversations_id ON conversations (id);

CREATE TABLE IF NOT EXISTS course_assignments (
	id SERIAL NOT NULL, 
	course_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT NOT NULL, 
	instructions TEXT, 
	assignment_type VARCHAR(50), 
	points_possible FLOAT, 
	created_date TIMESTAMP WITHOUT TIME ZONE, 
	due_date TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	submission_close_date TIMESTAMP WITHOUT TIME ZONE, 
	allow_late_submission BOOLEAN, 
	late_penalty_percentage FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(course_id) REFERENCES online_courses (id)
);

CREATE INDEX IF NOT EXISTS ix_course_assignments_id ON course_assignments (id);

CREATE TABLE IF NOT EXISTS course_modules (
	id SERIAL NOT NULL, 
	course_id INTEGER NOT NULL, 
	module_number INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	order_sequence INTEGER, 
	is_locked BOOLEAN, 
	unlock_date TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(course_id) REFERENCES online_courses (id)
);

CREATE INDEX IF NOT EXISTS ix_course_modules_id ON course_modules (id);

CREATE TABLE IF NOT EXISTS daily_attendance (
	id SERIAL NOT NULL, 
	date DATE NOT NULL, 
	status daily_attendance_status NOT NULL, 
	note VARCHAR(255), 
	institution_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	school_class_id INTEGER NOT NULL, 
	recorded_by_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(school_class_id) REFERENCES school_classes (id) ON DELETE CASCADE, 
	FOREIGN KEY(recorded_by_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_daily_attendance_date ON daily_attendance (date);

CREATE INDEX IF NOT EXISTS ix_daily_attendance_id ON daily_attendance (id);

CREATE INDEX IF NOT EXISTS ix_daily_attendance_school_class_id ON daily_attendance (school_class_id);

CREATE INDEX IF NOT EXISTS ix_daily_attendance_student_id ON daily_attendance (student_id);

CREATE INDEX IF NOT EXISTS ix_daily_attendance_institution_id ON daily_attendance (institution_id);

CREATE TABLE IF NOT EXISTS enrollments (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	academic_year_id INTEGER NOT NULL, 
	grade_level_id INTEGER NOT NULL, 
	institution_id INTEGER NOT NULL, 
	status VARCHAR(50) NOT NULL, 
	school_class_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(academic_year_id) REFERENCES academic_years (id) ON DELETE CASCADE, 
	FOREIGN KEY(grade_level_id) REFERENCES grade_levels (id) ON DELETE CASCADE, 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(school_class_id) REFERENCES school_classes (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_enrollments_student_id ON enrollments (student_id);

CREATE INDEX IF NOT EXISTS ix_enrollments_grade_level_id ON enrollments (grade_level_id);

CREATE INDEX IF NOT EXISTS ix_enrollments_school_class_id ON enrollments (school_class_id);

CREATE INDEX IF NOT EXISTS ix_enrollments_id ON enrollments (id);

CREATE INDEX IF NOT EXISTS ix_enrollments_academic_year_id ON enrollments (academic_year_id);

CREATE INDEX IF NOT EXISTS ix_enrollments_institution_id ON enrollments (institution_id);

CREATE TABLE IF NOT EXISTS exams (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	subject_id INTEGER NOT NULL, 
	group_id INTEGER, 
	created_by_id INTEGER NOT NULL, 
	total_points FLOAT, 
	duration_minutes INTEGER, 
	passing_score FLOAT, 
	status examstatus, 
	auto_grade BOOLEAN, 
	show_answers BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	published_at TIMESTAMP WITHOUT TIME ZONE, 
	start_date TIMESTAMP WITHOUT TIME ZONE, 
	end_date TIMESTAMP WITHOUT TIME ZONE, 
	is_file_based BOOLEAN, 
	file_path VARCHAR(500), 
	file_name VARCHAR(255), 
	custom_data TEXT, 
	is_imported BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id), 
	FOREIGN KEY(group_id) REFERENCES groups (id), 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_exams_id ON exams (id);

CREATE INDEX IF NOT EXISTS ix_exams_institution_id ON exams (institution_id);

CREATE TABLE IF NOT EXISTS gradebook_levels (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	created_by_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	passing_percentage FLOAT, 
	expected_exams INTEGER, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE CASCADE, 
	FOREIGN KEY(created_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_gradebook_levels_institution_id ON gradebook_levels (institution_id);

CREATE INDEX IF NOT EXISTS ix_gradebook_levels_group_id ON gradebook_levels (group_id);

CREATE INDEX IF NOT EXISTS ix_gradebook_levels_id ON gradebook_levels (id);

CREATE TABLE IF NOT EXISTS grades (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	term_id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	value FLOAT NOT NULL, 
	weight VARCHAR(50) NOT NULL, 
	date DATE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(term_id) REFERENCES terms (id) ON DELETE CASCADE, 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_grades_student_id ON grades (student_id);

CREATE INDEX IF NOT EXISTS ix_grades_term_id ON grades (term_id);

CREATE INDEX IF NOT EXISTS ix_grades_group_id ON grades (group_id);

CREATE INDEX IF NOT EXISTS ix_grades_id ON grades (id);

CREATE TABLE IF NOT EXISTS school_grades (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	school_class_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	term_id INTEGER NOT NULL, 
	value FLOAT NOT NULL, 
	grade_date DATE NOT NULL, 
	recorded_by_id INTEGER, 
	comment TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_school_grade_unique UNIQUE (student_id, school_class_id, subject_id, term_id, grade_date), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(school_class_id) REFERENCES school_classes (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE, 
	FOREIGN KEY(term_id) REFERENCES terms (id) ON DELETE CASCADE, 
	FOREIGN KEY(recorded_by_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_school_grades_class ON school_grades (school_class_id);

CREATE INDEX IF NOT EXISTS ix_school_grades_student ON school_grades (student_id);

CREATE INDEX IF NOT EXISTS ix_school_grades_term ON school_grades (term_id);

CREATE INDEX IF NOT EXISTS ix_school_grades_id ON school_grades (id);

CREATE TABLE IF NOT EXISTS school_final_grades (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	school_class_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	term_id INTEGER, 
	value FLOAT NOT NULL, 
	recorded_by_id INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(school_class_id) REFERENCES school_classes (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE, 
	FOREIGN KEY(term_id) REFERENCES terms (id) ON DELETE CASCADE, 
	FOREIGN KEY(recorded_by_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_school_final_grades_class ON school_final_grades (school_class_id);

CREATE INDEX IF NOT EXISTS ix_school_final_grades_student ON school_final_grades (student_id);

CREATE TABLE IF NOT EXISTS group_students (
	id SERIAL NOT NULL, 
	group_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	is_active BOOLEAN, 
	payment_day INTEGER, 
	custom_monthly_fee FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_group_students_id ON group_students (id);

CREATE TABLE IF NOT EXISTS ielts_listening_sections (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	section_number INTEGER NOT NULL, 
	title VARCHAR(255), 
	description TEXT, 
	audio_file_path VARCHAR(500), 
	audio_url VARCHAR(500), 
	duration_seconds INTEGER NOT NULL, 
	transcript TEXT, 
	difficulty_level VARCHAR(50), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES ielts_exams (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_listening_sections_id ON ielts_listening_sections (id);

CREATE TABLE IF NOT EXISTS ielts_reading_passages (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	passage_number INTEGER NOT NULL, 
	title VARCHAR(255), 
	passage_text TEXT NOT NULL, 
	word_count INTEGER, 
	difficulty_level VARCHAR(50), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES ielts_exams (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_reading_passages_id ON ielts_reading_passages (id);

CREATE TABLE IF NOT EXISTS ielts_submissions (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	reading_score FLOAT, 
	reading_correct INTEGER, 
	reading_band VARCHAR(10), 
	listening_score FLOAT, 
	listening_correct INTEGER, 
	listening_band VARCHAR(10), 
	writing_task1_band VARCHAR(10), 
	writing_task2_band VARCHAR(10), 
	writing_overall_band VARCHAR(10), 
	overall_band_score FLOAT, 
	status ieltssubmissionstatus, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES ielts_exams (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_submissions_id ON ielts_submissions (id);

CREATE TABLE IF NOT EXISTS ielts_writing_tasks (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	task_number INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT NOT NULL, 
	task_instructions TEXT, 
	word_count_min INTEGER, 
	word_count_max INTEGER, 
	time_limit_minutes INTEGER, 
	max_band_score FLOAT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES ielts_exams (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_writing_tasks_id ON ielts_writing_tasks (id);

CREATE TABLE IF NOT EXISTS leaderboard_events (
	id SERIAL NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	start_date TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	end_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	is_active BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_leaderboard_events_id ON leaderboard_events (id);

CREATE TABLE IF NOT EXISTS lessons (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	lesson_date DATE NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id), 
	FOREIGN KEY(group_id) REFERENCES groups (id)
);

CREATE INDEX IF NOT EXISTS ix_lessons_id ON lessons (id);

CREATE TABLE IF NOT EXISTS live_classes (
	id SERIAL NOT NULL, 
	course_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	class_date TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	duration_minutes INTEGER, 
	class_time VARCHAR(10), 
	meeting_platform VARCHAR(50), 
	meeting_url VARCHAR(500), 
	meeting_id VARCHAR(100), 
	password VARCHAR(100), 
	is_recorded BOOLEAN, 
	recording_url VARCHAR(500), 
	recording_file_path VARCHAR(500), 
	status VARCHAR(50), 
	max_participants INTEGER, 
	actual_participants INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(course_id) REFERENCES online_courses (id)
);

CREATE INDEX IF NOT EXISTS ix_live_classes_id ON live_classes (id);

CREATE TABLE IF NOT EXISTS materials (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	file_path VARCHAR(500) NOT NULL, 
	file_name VARCHAR(255) NOT NULL, 
	file_type VARCHAR(50) NOT NULL, 
	file_size INTEGER, 
	teacher_id INTEGER NOT NULL, 
	group_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id), 
	FOREIGN KEY(group_id) REFERENCES groups (id)
);

CREATE INDEX IF NOT EXISTS ix_materials_id ON materials (id);

CREATE TABLE IF NOT EXISTS monthly_fees (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	institution_id INTEGER NOT NULL, 
	amount FLOAT NOT NULL, 
	billing_date TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	month INTEGER NOT NULL, 
	year INTEGER NOT NULL, 
	status VARCHAR(20), 
	due_date DATE, 
	paid_at TIMESTAMP WITH TIME ZONE, 
	payment_id INTEGER, 
	notes VARCHAR(500), 
	group_id INTEGER, 
	grade_level_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(payment_id) REFERENCES payments (id) ON DELETE SET NULL, 
	FOREIGN KEY(group_id) REFERENCES groups (id) ON DELETE SET NULL, 
	FOREIGN KEY(grade_level_id) REFERENCES grade_levels (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_monthly_fees_student_id ON monthly_fees (student_id);

CREATE INDEX IF NOT EXISTS ix_monthly_fees_id ON monthly_fees (id);

CREATE INDEX IF NOT EXISTS ix_monthly_fees_institution_id ON monthly_fees (institution_id);

CREATE TABLE IF NOT EXISTS post_likes (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_post_likes_id ON post_likes (id);

CREATE TABLE IF NOT EXISTS student_books (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	author VARCHAR(255), 
	subject_id INTEGER, 
	description TEXT, 
	file_path VARCHAR(500) NOT NULL, 
	cover_image VARCHAR(500), 
	file_size INTEGER, 
	file_type VARCHAR(50), 
	assigned_by_id INTEGER NOT NULL, 
	assigned_to_group_id INTEGER, 
	assigned_to_student_id INTEGER, 
	is_required BOOLEAN, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL, 
	FOREIGN KEY(assigned_by_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(assigned_to_group_id) REFERENCES groups (id) ON DELETE SET NULL, 
	FOREIGN KEY(assigned_to_student_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_student_books_id ON student_books (id);

CREATE TABLE IF NOT EXISTS student_enrollments (
	id SERIAL NOT NULL, 
	course_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	status enrollmentstatus, 
	enrollment_date TIMESTAMP WITHOUT TIME ZONE, 
	completion_date TIMESTAMP WITHOUT TIME ZONE, 
	completion_percentage FLOAT, 
	lessons_completed INTEGER, 
	total_lessons INTEGER, 
	overall_grade VARCHAR(10), 
	overall_score FLOAT, 
	last_activity_date TIMESTAMP WITHOUT TIME ZONE, 
	total_time_spent_minutes INTEGER, 
	certificate_earned BOOLEAN, 
	certificate_issued_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(course_id) REFERENCES online_courses (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_student_enrollments_id ON student_enrollments (id);

CREATE TABLE IF NOT EXISTS timetables (
	id SERIAL NOT NULL, 
	day_of_week dayofweek NOT NULL, 
	start_time TIME WITHOUT TIME ZONE NOT NULL, 
	end_time TIME WITHOUT TIME ZONE NOT NULL, 
	room_number VARCHAR(50), 
	institution_id INTEGER NOT NULL, 
	school_class_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	academic_year_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(school_class_id) REFERENCES school_classes (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE, 
	FOREIGN KEY(teacher_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(academic_year_id) REFERENCES academic_years (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_timetables_academic_year_id ON timetables (academic_year_id);

CREATE INDEX IF NOT EXISTS ix_timetables_day_of_week ON timetables (day_of_week);

CREATE INDEX IF NOT EXISTS ix_timetables_institution_id ON timetables (institution_id);

CREATE INDEX IF NOT EXISTS ix_timetables_id ON timetables (id);

CREATE INDEX IF NOT EXISTS ix_timetables_school_class_id ON timetables (school_class_id);

CREATE TABLE IF NOT EXISTS units (
	id SERIAL NOT NULL, 
	book_id INTEGER NOT NULL, 
	unit_number INTEGER NOT NULL, 
	title VARCHAR(500) NOT NULL, 
	description TEXT, 
	start_page INTEGER NOT NULL, 
	end_page INTEGER NOT NULL, 
	page_count INTEGER GENERATED ALWAYS AS (end_page - start_page + 1) STORED, 
	learning_objectives JSON, 
	prerequisites JSON, 
	ai_confidence FLOAT, 
	ai_generated BOOLEAN, 
	extraction_method VARCHAR(50), 
	needs_review BOOLEAN, 
	reviewed_by_user_id INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	teacher_notes TEXT, 
	content_text TEXT, 
	content_html TEXT, 
	estimated_duration_min INTEGER, 
	difficulty_level VARCHAR(50), 
	tags JSON, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT check_page_range CHECK (end_page >= start_page), 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewed_by_user_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS idx_units_book ON units (book_id);

CREATE INDEX IF NOT EXISTS ix_units_needs_review ON units (needs_review);

CREATE INDEX IF NOT EXISTS ix_units_book_id ON units (book_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_units_book_number ON units (book_id, unit_number);

CREATE INDEX IF NOT EXISTS ix_units_id ON units (id);

CREATE INDEX IF NOT EXISTS idx_units_needs_review ON units (needs_review);

CREATE TABLE IF NOT EXISTS workbook_exercises (
	id SERIAL NOT NULL, 
	workbook_id INTEGER NOT NULL, 
	unit_name VARCHAR(255) NOT NULL, 
	lesson_name VARCHAR(255) NOT NULL, 
	exercise_number INTEGER NOT NULL, 
	exercise_type VARCHAR(50) NOT NULL, 
	exercise_text TEXT NOT NULL, 
	instructions TEXT, 
	options JSON, 
	correct_answer VARCHAR(500) NOT NULL, 
	correct_answers_list JSON, 
	case_sensitive BOOLEAN, 
	accept_partial BOOLEAN, 
	points INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(workbook_id) REFERENCES interactive_workbooks (id)
);

CREATE INDEX IF NOT EXISTS ix_workbook_exercises_id ON workbook_exercises (id);

CREATE TABLE IF NOT EXISTS workbook_progress (
	id SERIAL NOT NULL, 
	workbook_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	total_exercises INTEGER, 
	exercises_completed INTEGER, 
	exercises_correct INTEGER, 
	total_points FLOAT, 
	points_earned FLOAT, 
	completion_percentage FLOAT, 
	time_spent_minutes FLOAT, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(workbook_id) REFERENCES interactive_workbooks (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_workbook_progress_id ON workbook_progress (id);

CREATE TABLE IF NOT EXISTS workbook_submissions (
	id SERIAL NOT NULL, 
	workbook_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	submission_file_path VARCHAR(500), 
	submission_notes TEXT, 
	score_obtained FLOAT, 
	max_score FLOAT, 
	percentage FLOAT, 
	teacher_feedback TEXT, 
	status workbooksubmissionstatus, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	submitted_to_teacher BOOLEAN, 
	teacher_notified_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(workbook_id) REFERENCES workbooks (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_workbook_submissions_id ON workbook_submissions (id);

CREATE TABLE IF NOT EXISTS assignment_submissions (
	id SERIAL NOT NULL, 
	assignment_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	submission_text TEXT, 
	submission_file_path VARCHAR(500), 
	submission_file_name VARCHAR(255), 
	submitted_date TIMESTAMP WITHOUT TIME ZONE, 
	submission_status assignmentstatus, 
	is_late BOOLEAN, 
	score_earned FLOAT, 
	percentage FLOAT, 
	teacher_feedback TEXT, 
	graded_date TIMESTAMP WITHOUT TIME ZONE, 
	graded_by_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(assignment_id) REFERENCES course_assignments (id), 
	FOREIGN KEY(student_id) REFERENCES users (id), 
	FOREIGN KEY(graded_by_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_assignment_submissions_id ON assignment_submissions (id);

CREATE TABLE IF NOT EXISTS book_contents (
	id SERIAL NOT NULL, 
	book_id INTEGER NOT NULL, 
	chapter_number INTEGER NOT NULL, 
	chapter_title VARCHAR(500), 
	page_number INTEGER NOT NULL, 
	page_content TEXT NOT NULL, 
	exercises JSON, 
	processing_method VARCHAR(50), 
	ocr_confidence FLOAT, 
	needs_review BOOLEAN, 
	reviewed_text TEXT, 
	reviewed_by INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	is_reviewed BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(book_id) REFERENCES student_books (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewed_by) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_book_contents_id ON book_contents (id);

CREATE TABLE IF NOT EXISTS book_processing_jobs (
	id SERIAL NOT NULL, 
	book_id INTEGER NOT NULL, 
	status VARCHAR(50) NOT NULL, 
	job_type VARCHAR(50) NOT NULL, 
	priority INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	retry_count INTEGER, 
	max_retries INTEGER, 
	error_message TEXT, 
	job_metadata JSON, 
	celery_task_id VARCHAR(255), 
	PRIMARY KEY (id), 
	FOREIGN KEY(book_id) REFERENCES student_books (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_book_processing_jobs_celery_task_id ON book_processing_jobs (celery_task_id);

CREATE INDEX IF NOT EXISTS ix_book_processing_jobs_book_id ON book_processing_jobs (book_id);

CREATE INDEX IF NOT EXISTS ix_book_processing_jobs_status ON book_processing_jobs (status);

CREATE INDEX IF NOT EXISTS ix_book_processing_jobs_id ON book_processing_jobs (id);

CREATE TABLE IF NOT EXISTS book_progress (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	book_id INTEGER NOT NULL, 
	status VARCHAR(50), 
	completion_percentage FLOAT, 
	total_units INTEGER, 
	units_started INTEGER, 
	units_completed INTEGER, 
	total_exercises INTEGER, 
	exercises_attempted INTEGER, 
	exercises_correct INTEGER, 
	total_points_earned FLOAT, 
	total_points_possible FLOAT, 
	overall_score_percentage FLOAT GENERATED ALWAYS AS (CASE WHEN total_points_possible > 0 THEN (total_points_earned / total_points_possible) * 100 ELSE 0 END) STORED, 
	total_time_spent_seconds INTEGER, 
	current_unit_id INTEGER, 
	current_page INTEGER, 
	bookmarks JSON, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	last_accessed_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT check_book_completion_percentage CHECK (completion_percentage >= 0 AND completion_percentage <= 100), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE, 
	FOREIGN KEY(current_unit_id) REFERENCES units (id)
);

CREATE INDEX IF NOT EXISTS ix_book_progress_status ON book_progress (status);

CREATE INDEX IF NOT EXISTS idx_book_progress_status ON book_progress (status);

CREATE INDEX IF NOT EXISTS ix_book_progress_book_id ON book_progress (book_id);

CREATE INDEX IF NOT EXISTS idx_book_progress_book ON book_progress (book_id);

CREATE INDEX IF NOT EXISTS ix_book_progress_student_id ON book_progress (student_id);

CREATE INDEX IF NOT EXISTS ix_book_progress_id ON book_progress (id);

CREATE INDEX IF NOT EXISTS idx_book_progress_student ON book_progress (student_id);

CREATE INDEX IF NOT EXISTS idx_book_progress_composite ON book_progress (student_id, status, completion_percentage);

CREATE UNIQUE INDEX IF NOT EXISTS idx_book_progress_unique ON book_progress (student_id, book_id);

CREATE TABLE IF NOT EXISTS conversation_participants (
	id SERIAL NOT NULL, 
	conversation_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	joined_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	last_read_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(conversation_id) REFERENCES conversations (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_conversation_participants_id ON conversation_participants (id);

CREATE TABLE IF NOT EXISTS course_lessons (
	id SERIAL NOT NULL, 
	module_id INTEGER NOT NULL, 
	lesson_number INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	lesson_content TEXT, 
	video_url VARCHAR(500), 
	video_file_path VARCHAR(500), 
	duration_minutes INTEGER, 
	order_sequence INTEGER, 
	is_published BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(module_id) REFERENCES course_modules (id)
);

CREATE INDEX IF NOT EXISTS ix_course_lessons_id ON course_lessons (id);

CREATE TABLE IF NOT EXISTS exam_questions (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	question_text TEXT NOT NULL, 
	question_type questiontype, 
	points FLOAT, 
	sequence_order INTEGER NOT NULL, 
	option_a VARCHAR(500), 
	option_b VARCHAR(500), 
	option_c VARCHAR(500), 
	option_d VARCHAR(500), 
	correct_answer VARCHAR(500), 
	explanation TEXT, 
	input_mode VARCHAR(50), 
	reference_passage_id INTEGER, 
	gaps TEXT, 
	left_items TEXT, 
	right_items TEXT, 
	correct_matches TEXT, 
	items_to_order TEXT, 
	correct_sequence TEXT, 
	diagram_image_url VARCHAR(500), 
	label_points TEXT, 
	requires_teacher_grading BOOLEAN, 
	allow_multiple_answers BOOLEAN, 
	additional_data TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES exams (id)
);

CREATE INDEX IF NOT EXISTS ix_exam_questions_id ON exam_questions (id);

CREATE TABLE IF NOT EXISTS exam_submissions (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	score_obtained FLOAT, 
	total_score FLOAT, 
	percentage FLOAT, 
	is_passed BOOLEAN, 
	status submissionstatus, 
	tab_switch_count INTEGER, 
	warning_count INTEGER, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	submitted_to_admin BOOLEAN, 
	admin_notified_at TIMESTAMP WITHOUT TIME ZONE, 
	admin_feedback TEXT, 
	response_text TEXT, 
	response_file_path VARCHAR(500), 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES exams (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_exam_submissions_id ON exam_submissions (id);

CREATE TABLE IF NOT EXISTS exercises (
	id SERIAL NOT NULL, 
	unit_id INTEGER NOT NULL, 
	book_id INTEGER NOT NULL, 
	exercise_number VARCHAR(50) NOT NULL, 
	sequence_order INTEGER NOT NULL, 
	exercise_type VARCHAR(50) NOT NULL, 
	question_text TEXT NOT NULL, 
	instructions TEXT, 
	context_passage TEXT, 
	options JSON, 
	correct_answer JSON NOT NULL, 
	alternative_answers JSON, 
	points FLOAT NOT NULL, 
	auto_gradable BOOLEAN, 
	requires_teacher_grading BOOLEAN, 
	ai_confidence FLOAT, 
	ai_generated BOOLEAN, 
	extraction_source VARCHAR(50), 
	needs_review BOOLEAN, 
	review_reason VARCHAR(255), 
	reviewed_by_user_id INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	teacher_corrections JSON, 
	difficulty_level VARCHAR(50), 
	bloom_taxonomy_level VARCHAR(50), 
	estimated_time_seconds INTEGER, 
	hints JSON, 
	explanation TEXT, 
	image_url VARCHAR(1000), 
	diagram_url VARCHAR(1000), 
	source_page_number INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(unit_id) REFERENCES units (id) ON DELETE CASCADE, 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewed_by_user_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_exercises_book_id ON exercises (book_id);

CREATE INDEX IF NOT EXISTS idx_exercises_book ON exercises (book_id);

CREATE INDEX IF NOT EXISTS ix_exercises_exercise_type ON exercises (exercise_type);

CREATE INDEX IF NOT EXISTS ix_exercises_id ON exercises (id);

CREATE INDEX IF NOT EXISTS idx_exercises_type ON exercises (exercise_type);

CREATE INDEX IF NOT EXISTS idx_exercises_needs_review ON exercises (needs_review);

CREATE INDEX IF NOT EXISTS idx_exercises_sequence ON exercises (unit_id, sequence_order);

CREATE INDEX IF NOT EXISTS ix_exercises_unit_id ON exercises (unit_id);

CREATE INDEX IF NOT EXISTS ix_exercises_needs_review ON exercises (needs_review);

CREATE INDEX IF NOT EXISTS idx_exercises_unit ON exercises (unit_id);

CREATE TABLE IF NOT EXISTS gradebook_exams (
	id SERIAL NOT NULL, 
	level_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	max_score FLOAT, 
	exam_date TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(level_id) REFERENCES gradebook_levels (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_gradebook_exams_id ON gradebook_exams (id);

CREATE TABLE IF NOT EXISTS ielts_listening_questions (
	id SERIAL NOT NULL, 
	section_id INTEGER NOT NULL, 
	question_number INTEGER NOT NULL, 
	question_text TEXT NOT NULL, 
	question_type ieltsquestiontype, 
	option_a VARCHAR(255), 
	option_b VARCHAR(255), 
	option_c VARCHAR(255), 
	option_d VARCHAR(255), 
	correct_answer VARCHAR(255) NOT NULL, 
	points FLOAT, 
	explanation TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(section_id) REFERENCES ielts_listening_sections (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_listening_questions_id ON ielts_listening_questions (id);

CREATE TABLE IF NOT EXISTS ielts_reading_questions (
	id SERIAL NOT NULL, 
	passage_id INTEGER NOT NULL, 
	question_number INTEGER NOT NULL, 
	question_text TEXT NOT NULL, 
	question_type ieltsquestiontype, 
	option_a VARCHAR(255), 
	option_b VARCHAR(255), 
	option_c VARCHAR(255), 
	option_d VARCHAR(255), 
	correct_answer VARCHAR(255) NOT NULL, 
	points FLOAT, 
	explanation TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(passage_id) REFERENCES ielts_reading_passages (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_reading_questions_id ON ielts_reading_questions (id);

CREATE TABLE IF NOT EXISTS ielts_writing_submissions (
	id SERIAL NOT NULL, 
	task_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	written_text TEXT NOT NULL, 
	word_count INTEGER, 
	band_score FLOAT, 
	grammatical_accuracy_score FLOAT, 
	vocabulary_score FLOAT, 
	task_response_score FLOAT, 
	coherence_cohesion_score FLOAT, 
	teacher_feedback TEXT, 
	grammar_comments TEXT, 
	vocabulary_comments TEXT, 
	task_response_comments TEXT, 
	coherence_comments TEXT, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(task_id) REFERENCES ielts_writing_tasks (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_writing_submissions_id ON ielts_writing_submissions (id);

CREATE TABLE IF NOT EXISTS leaderboard_winners (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	event_id INTEGER NOT NULL, 
	rank INTEGER NOT NULL, 
	total_points INTEGER NOT NULL, 
	certificate_url VARCHAR(255), 
	verify_code VARCHAR(32), 
	prize_awarded BOOLEAN, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(event_id) REFERENCES leaderboard_events (id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_leaderboard_winners_verify_code ON leaderboard_winners (verify_code);

CREATE INDEX IF NOT EXISTS ix_leaderboard_winners_id ON leaderboard_winners (id);

CREATE TABLE IF NOT EXISTS live_class_attendances (
	id SERIAL NOT NULL, 
	live_class_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	joined_at TIMESTAMP WITHOUT TIME ZONE, 
	left_at TIMESTAMP WITHOUT TIME ZONE, 
	duration_minutes INTEGER, 
	is_present BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(live_class_id) REFERENCES live_classes (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_live_class_attendances_id ON live_class_attendances (id);

CREATE TABLE IF NOT EXISTS messages (
	id SERIAL NOT NULL, 
	conversation_id INTEGER NOT NULL, 
	sender_id INTEGER NOT NULL, 
	content TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	edited_at TIMESTAMP WITH TIME ZONE, 
	is_deleted BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(conversation_id) REFERENCES conversations (id) ON DELETE CASCADE, 
	FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_messages_id ON messages (id);

CREATE TABLE IF NOT EXISTS passages (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	title VARCHAR(255), 
	text TEXT NOT NULL, 
	images TEXT, 
	sequence_order INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES exams (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_passages_id ON passages (id);

CREATE TABLE IF NOT EXISTS student_book_progress (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	book_id INTEGER NOT NULL, 
	current_page INTEGER, 
	current_chapter INTEGER, 
	total_pages_read INTEGER, 
	completion_percentage FLOAT, 
	time_spent_minutes FLOAT, 
	last_read_at TIMESTAMP WITHOUT TIME ZONE, 
	bookmarks JSON, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(book_id) REFERENCES student_books (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_student_book_progress_id ON student_book_progress (id);

CREATE TABLE IF NOT EXISTS student_course_progress (
	id SERIAL NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	modules_completed INTEGER, 
	total_modules INTEGER, 
	lessons_completed INTEGER, 
	total_lessons INTEGER, 
	assignments_submitted INTEGER, 
	total_assignments INTEGER, 
	average_assignment_score FLOAT, 
	quiz_score FLOAT, 
	last_updated TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(enrollment_id) REFERENCES student_enrollments (id)
);

CREATE INDEX IF NOT EXISTS ix_student_course_progress_id ON student_course_progress (id);

CREATE TABLE IF NOT EXISTS student_exercise_submissions (
	id SERIAL NOT NULL, 
	workbook_id INTEGER NOT NULL, 
	exercise_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	student_answer VARCHAR(1000) NOT NULL, 
	is_correct BOOLEAN, 
	points_earned FLOAT, 
	feedback TEXT, 
	teacher_feedback TEXT, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(workbook_id) REFERENCES interactive_workbooks (id), 
	FOREIGN KEY(exercise_id) REFERENCES workbook_exercises (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_student_exercise_submissions_id ON student_exercise_submissions (id);

CREATE TABLE IF NOT EXISTS student_rating_logs (
	id SERIAL NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	event_id INTEGER NOT NULL, 
	points INTEGER NOT NULL, 
	reason VARCHAR(50) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(teacher_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(event_id) REFERENCES leaderboard_events (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_student_rating_logs_id ON student_rating_logs (id);

CREATE TABLE IF NOT EXISTS unit_progress (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	unit_id INTEGER NOT NULL, 
	book_id INTEGER NOT NULL, 
	status VARCHAR(50), 
	completion_percentage FLOAT, 
	total_exercises INTEGER, 
	exercises_attempted INTEGER, 
	exercises_correct INTEGER, 
	total_points_earned FLOAT, 
	total_points_possible FLOAT, 
	score_percentage FLOAT GENERATED ALWAYS AS (CASE WHEN total_points_possible > 0 THEN (total_points_earned / total_points_possible) * 100 ELSE 0 END) STORED, 
	time_spent_seconds INTEGER, 
	estimated_time_remaining INTEGER, 
	current_page INTEGER, 
	pages_read INTEGER, 
	reading_percentage FLOAT, 
	last_accessed_at TIMESTAMP WITHOUT TIME ZONE, 
	access_count INTEGER, 
	mastery_level VARCHAR(50), 
	needs_help BOOLEAN, 
	flagged_for_teacher BOOLEAN, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT check_completion_percentage CHECK (completion_percentage >= 0 AND completion_percentage <= 100), 
	CONSTRAINT check_exercises_attempted CHECK (exercises_attempted <= total_exercises), 
	CONSTRAINT check_exercises_correct CHECK (exercises_correct <= exercises_attempted), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(unit_id) REFERENCES units (id) ON DELETE CASCADE, 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_unit_progress_student_id ON unit_progress (student_id);

CREATE INDEX IF NOT EXISTS idx_unit_progress_student ON unit_progress (student_id);

CREATE INDEX IF NOT EXISTS ix_unit_progress_id ON unit_progress (id);

CREATE INDEX IF NOT EXISTS idx_unit_progress_status ON unit_progress (status);

CREATE INDEX IF NOT EXISTS idx_unit_progress_composite ON unit_progress (student_id, book_id, status);

CREATE INDEX IF NOT EXISTS ix_unit_progress_status ON unit_progress (status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unit_progress_unique ON unit_progress (student_id, unit_id);

CREATE INDEX IF NOT EXISTS idx_unit_progress_book ON unit_progress (book_id);

CREATE INDEX IF NOT EXISTS ix_unit_progress_book_id ON unit_progress (book_id);

CREATE INDEX IF NOT EXISTS idx_unit_progress_unit ON unit_progress (unit_id);

CREATE INDEX IF NOT EXISTS ix_unit_progress_unit_id ON unit_progress (unit_id);

CREATE TABLE IF NOT EXISTS workbook_performance_detail (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	workbook_id INTEGER NOT NULL, 
	submission_id INTEGER NOT NULL, 
	total_questions INTEGER, 
	correct_answers INTEGER, 
	wrong_answers INTEGER, 
	partially_correct INTEGER, 
	time_spent_minutes INTEGER, 
	strong_topics VARCHAR(500), 
	weak_topics VARCHAR(500), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id), 
	FOREIGN KEY(workbook_id) REFERENCES workbooks (id), 
	FOREIGN KEY(submission_id) REFERENCES workbook_submissions (id)
);

CREATE INDEX IF NOT EXISTS ix_workbook_performance_detail_id ON workbook_performance_detail (id);

CREATE TABLE IF NOT EXISTS exam_answers (
	id SERIAL NOT NULL, 
	submission_id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	answer_text TEXT, 
	is_correct BOOLEAN, 
	points_earned FLOAT, 
	answered_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(submission_id) REFERENCES exam_submissions (id), 
	FOREIGN KEY(question_id) REFERENCES exam_questions (id)
);

CREATE INDEX IF NOT EXISTS ix_exam_answers_id ON exam_answers (id);

CREATE TABLE IF NOT EXISTS exam_performance_detail (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	exam_id INTEGER NOT NULL, 
	submission_id INTEGER NOT NULL, 
	total_questions INTEGER, 
	correct_answers INTEGER, 
	wrong_answers INTEGER, 
	skipped_questions INTEGER, 
	time_taken_minutes INTEGER, 
	weak_topics VARCHAR(500), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id), 
	FOREIGN KEY(exam_id) REFERENCES exams (id), 
	FOREIGN KEY(submission_id) REFERENCES exam_submissions (id)
);

CREATE INDEX IF NOT EXISTS ix_exam_performance_detail_id ON exam_performance_detail (id);

CREATE TABLE IF NOT EXISTS gradebook_scores (
	id SERIAL NOT NULL, 
	exam_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	score FLOAT NOT NULL, 
	comment TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exam_id) REFERENCES gradebook_exams (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_gradebook_scores_id ON gradebook_scores (id);

CREATE TABLE IF NOT EXISTS ielts_listening_answers (
	id SERIAL NOT NULL, 
	submission_id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	student_answer VARCHAR(500) NOT NULL, 
	is_correct BOOLEAN, 
	points_earned FLOAT, 
	answered_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(submission_id) REFERENCES ielts_submissions (id), 
	FOREIGN KEY(question_id) REFERENCES ielts_listening_questions (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_listening_answers_id ON ielts_listening_answers (id);

CREATE TABLE IF NOT EXISTS ielts_reading_answers (
	id SERIAL NOT NULL, 
	submission_id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	student_answer VARCHAR(500) NOT NULL, 
	is_correct BOOLEAN, 
	points_earned FLOAT, 
	answered_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(submission_id) REFERENCES ielts_submissions (id), 
	FOREIGN KEY(question_id) REFERENCES ielts_reading_questions (id)
);

CREATE INDEX IF NOT EXISTS ix_ielts_reading_answers_id ON ielts_reading_answers (id);

CREATE TABLE IF NOT EXISTS lesson_resources (
	id SERIAL NOT NULL, 
	lesson_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	description TEXT, 
	resource_type VARCHAR(50), 
	file_path VARCHAR(500) NOT NULL, 
	file_name VARCHAR(255) NOT NULL, 
	file_size INTEGER, 
	download_count INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(lesson_id) REFERENCES course_lessons (id)
);

CREATE INDEX IF NOT EXISTS ix_lesson_resources_id ON lesson_resources (id);

CREATE TABLE IF NOT EXISTS student_answers (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	exercise_id INTEGER NOT NULL, 
	unit_id INTEGER NOT NULL, 
	book_id INTEGER NOT NULL, 
	submitted_answer JSON NOT NULL, 
	is_correct BOOLEAN, 
	points_earned FLOAT, 
	points_possible FLOAT, 
	auto_feedback TEXT, 
	teacher_feedback TEXT, 
	graded_by_user_id INTEGER, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	attempt_number INTEGER NOT NULL, 
	is_final_attempt BOOLEAN, 
	time_spent_seconds INTEGER, 
	confidence_level VARCHAR(50), 
	submitted_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT check_points_earned CHECK (points_earned <= points_possible), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(exercise_id) REFERENCES exercises (id) ON DELETE CASCADE, 
	FOREIGN KEY(unit_id) REFERENCES units (id) ON DELETE CASCADE, 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE, 
	FOREIGN KEY(graded_by_user_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_student_answers_exercise_id ON student_answers (exercise_id);

CREATE INDEX IF NOT EXISTS ix_student_answers_student_id ON student_answers (student_id);

CREATE INDEX IF NOT EXISTS idx_student_answers_student ON student_answers (student_id);

CREATE INDEX IF NOT EXISTS ix_student_answers_id ON student_answers (id);

CREATE INDEX IF NOT EXISTS idx_student_answers_book ON student_answers (book_id);

CREATE INDEX IF NOT EXISTS ix_student_answers_book_id ON student_answers (book_id);

CREATE INDEX IF NOT EXISTS idx_student_answers_grading ON student_answers (is_correct, graded_at);

CREATE INDEX IF NOT EXISTS idx_student_answers_composite ON student_answers (student_id, exercise_id, attempt_number);

CREATE INDEX IF NOT EXISTS ix_student_answers_unit_id ON student_answers (unit_id);

CREATE INDEX IF NOT EXISTS idx_student_answers_unit ON student_answers (unit_id);

CREATE INDEX IF NOT EXISTS idx_student_answers_exercise ON student_answers (exercise_id);

CREATE TABLE IF NOT EXISTS student_book_answers (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	book_id INTEGER NOT NULL, 
	content_id INTEGER NOT NULL, 
	exercise_number VARCHAR(50) NOT NULL, 
	student_answer TEXT NOT NULL, 
	is_correct BOOLEAN, 
	points_earned FLOAT, 
	auto_feedback TEXT, 
	teacher_feedback TEXT, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	graded_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(student_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(book_id) REFERENCES student_books (id) ON DELETE CASCADE, 
	FOREIGN KEY(content_id) REFERENCES book_contents (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_student_book_answers_id ON student_book_answers (id);

CREATE TABLE IF NOT EXISTS student_lesson_progress (
	id SERIAL NOT NULL, 
	lesson_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	is_completed BOOLEAN, 
	completion_percentage FLOAT, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	time_spent_minutes INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(lesson_id) REFERENCES course_lessons (id), 
	FOREIGN KEY(student_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS ix_student_lesson_progress_id ON student_lesson_progress (id);

CREATE TABLE IF NOT EXISTS teacher_reviews (
	id SERIAL NOT NULL, 
	teacher_id INTEGER NOT NULL, 
	book_id INTEGER, 
	unit_id INTEGER, 
	exercise_id INTEGER, 
	review_type VARCHAR(50) NOT NULL, 
	action VARCHAR(50) NOT NULL, 
	original_data JSON, 
	corrected_data JSON, 
	changes_summary TEXT, 
	review_notes TEXT, 
	quality_rating INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT check_quality_rating CHECK (quality_rating >= 1 AND quality_rating <= 5), 
	FOREIGN KEY(teacher_id) REFERENCES users (id), 
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE, 
	FOREIGN KEY(unit_id) REFERENCES units (id) ON DELETE CASCADE, 
	FOREIGN KEY(exercise_id) REFERENCES exercises (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_teacher_reviews_action ON teacher_reviews (action);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_action ON teacher_reviews (action);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_unit_id ON teacher_reviews (unit_id);

CREATE INDEX IF NOT EXISTS idx_teacher_reviews_type ON teacher_reviews (review_type);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_review_type ON teacher_reviews (review_type);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_book_id ON teacher_reviews (book_id);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_teacher_id ON teacher_reviews (teacher_id);

CREATE INDEX IF NOT EXISTS idx_teacher_reviews_book ON teacher_reviews (book_id);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_id ON teacher_reviews (id);

CREATE INDEX IF NOT EXISTS idx_teacher_reviews_teacher ON teacher_reviews (teacher_id);

CREATE INDEX IF NOT EXISTS ix_teacher_reviews_exercise_id ON teacher_reviews (exercise_id);

CREATE TABLE IF NOT EXISTS game_profiles (
	user_id INTEGER NOT NULL, 
	rating INTEGER DEFAULT 800 NOT NULL, 
	games_played INTEGER DEFAULT 0 NOT NULL, 
	wins INTEGER DEFAULT 0 NOT NULL, 
	losses INTEGER DEFAULT 0 NOT NULL, 
	draws INTEGER DEFAULT 0 NOT NULL, 
	best_rating INTEGER DEFAULT 800 NOT NULL, 
	character VARCHAR(20), 
	nickname VARCHAR(20), 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_game_profiles_rating ON game_profiles (rating);

CREATE TABLE IF NOT EXISTS game_seen_questions (
	user_id INTEGER NOT NULL, 
	qkey VARCHAR(160) NOT NULL, 
	seen_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (user_id, qkey), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS game_results (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	institution_id INTEGER, 
	game VARCHAR(30) NOT NULL, 
	mode VARCHAR(20) NOT NULL, 
	subject VARCHAR(20), 
	score INTEGER DEFAULT 0 NOT NULL, 
	correct INTEGER DEFAULT 0 NOT NULL, 
	total INTEGER DEFAULT 0 NOT NULL, 
	xp INTEGER DEFAULT 0 NOT NULL, 
	rating_change INTEGER DEFAULT 0 NOT NULL, 
	place INTEGER, 
	players INTEGER DEFAULT 1 NOT NULL, 
	room_code VARCHAR(12), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_game_results_user_id ON game_results (user_id);

CREATE INDEX IF NOT EXISTS ix_game_results_created_at ON game_results (created_at);

CREATE TABLE IF NOT EXISTS institution_activity (
	institution_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	hour_utc VARCHAR(13) NOT NULL, 
	requests INTEGER DEFAULT 0 NOT NULL, 
	PRIMARY KEY (institution_id, user_id, hour_utc), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_institution_activity_hour_utc ON institution_activity (hour_utc);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	token_hash VARCHAR(64) NOT NULL, 
	channel VARCHAR(20) NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	used_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_password_reset_tokens_hash ON password_reset_tokens (token_hash);

CREATE TABLE IF NOT EXISTS password_reset_requests (
	id SERIAL NOT NULL, 
	full_name VARCHAR(120) NOT NULL, 
	phone_number VARCHAR(20) NOT NULL, 
	institution_name VARCHAR(160), 
	note TEXT, 
	status VARCHAR(20) DEFAULT 'pending' NOT NULL, 
	resolved_by INTEGER, 
	resolved_at TIMESTAMP WITH TIME ZONE, 
	ip VARCHAR(64), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(resolved_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_password_reset_requests_status ON password_reset_requests (status);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
	id SERIAL NOT NULL, 
	provider VARCHAR(20) NOT NULL, 
	external_id VARCHAR(128) NOT NULL, 
	institution_id INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_payment_webhook_events_unique ON payment_webhook_events (provider, external_id);
