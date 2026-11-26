CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` text,
	`refresh_token_expires_at` text,
	`scope` text,
	`password` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`kind` text NOT NULL,
	`type` text NOT NULL,
	`static_path` text,
	`cloudinary_public_id` text,
	`filename` text,
	`mime_type` text,
	`size_bytes` integer,
	`width` integer,
	`height` integer,
	`alt_text` text,
	`caption` text,
	`folder` text DEFAULT 'general' NOT NULL,
	`office_id` text,
	`uploaded_by` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "media_assets_kind_enum" CHECK("media_assets"."kind" IN ('static', 'cloudinary', 'r2')),
	CONSTRAINT "media_assets_size_bytes_integer" CHECK(typeof("media_assets"."size_bytes") = 'integer' AND "media_assets"."size_bytes" BETWEEN -2147483648 AND 2147483647 OR "media_assets"."size_bytes" IS NULL),
	CONSTRAINT "media_assets_width_integer" CHECK(typeof("media_assets"."width") = 'integer' AND "media_assets"."width" BETWEEN -2147483648 AND 2147483647 OR "media_assets"."width" IS NULL),
	CONSTRAINT "media_assets_height_integer" CHECK(typeof("media_assets"."height") = 'integer' AND "media_assets"."height" BETWEEN -2147483648 AND 2147483647 OR "media_assets"."height" IS NULL)
);
--> statement-breakpoint
CREATE INDEX `media_assets_kind_folder_created_idx` ON `media_assets` (`kind`,`folder`,"created_at" desc);--> statement-breakpoint
CREATE UNIQUE INDEX `media_assets_static_path_idx` ON `media_assets` (`static_path`);--> statement-breakpoint
CREATE TABLE `offices` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`country` text NOT NULL,
	`timezone` text NOT NULL,
	`address_line1` text,
	`address_line2` text,
	`city` text,
	`state` text,
	`postcode` text,
	`phone` text,
	`phone_display` text,
	`whatsapp` text,
	`email` text,
	`maps_url` text,
	`maps_embed_url` text,
	`opening_hours` text,
	`social_links` text,
	`profile_html` text,
	`credentials_html` text,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "offices_status_enum" CHECK("offices"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "offices_sort_order_integer" CHECK(typeof("offices"."sort_order") = 'integer' AND "offices"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "offices"."sort_order" IS NULL),
	CONSTRAINT "offices_opening_hours_json" CHECK("offices"."opening_hours" IS NULL OR json_valid("offices"."opening_hours")),
	CONSTRAINT "offices_social_links_json" CHECK("offices"."social_links" IS NULL OR json_valid("offices"."social_links")),
	CONSTRAINT "offices_is_active_boolean" CHECK("offices"."is_active" IN (0, 1)),
	CONSTRAINT "offices_code_length" CHECK(length("offices"."code") <= 2)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `offices_slug_unique` ON `offices` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `offices_code_unique` ON `offices` (`code`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` text NOT NULL,
	`token` text NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_unique` ON `sessions` (`token`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`role` text DEFAULT 'member' NOT NULL,
	`office_id` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "users_email_verified_boolean" CHECK("users"."email_verified" IN (0, 1)),
	CONSTRAINT "users_role_enum" CHECK("users"."role" IN ('admin', 'member')),
	CONSTRAINT "users_is_active_boolean" CHECK("users"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL
);
--> statement-breakpoint
CREATE TABLE `partners` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`name` text NOT NULL,
	`logo_id` text,
	`website_url` text,
	`institution_id` text,
	`is_featured` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`logo_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`institution_id`) REFERENCES `institutions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "partners_status_enum" CHECK("partners"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "partners_sort_order_integer" CHECK(typeof("partners"."sort_order") = 'integer' AND "partners"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "partners"."sort_order" IS NULL),
	CONSTRAINT "partners_is_featured_boolean" CHECK("partners"."is_featured" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `partners_status_sort_idx` ON `partners` (`status`,`sort_order`);--> statement-breakpoint
CREATE TABLE `team_members` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`office_id` text,
	`slug` text NOT NULL,
	`full_name` text NOT NULL,
	`position` text,
	`photo_id` text,
	`bio_html` text,
	`qualifications` text,
	`expertise` text,
	`email` text,
	`phone` text,
	`linkedin_url` text,
	`facebook_url` text,
	`instagram_url` text,
	`tiktok_url` text,
	`is_co_founder` integer DEFAULT false NOT NULL,
	`is_featured` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`photo_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "team_members_status_enum" CHECK("team_members"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "team_members_sort_order_integer" CHECK(typeof("team_members"."sort_order") = 'integer' AND "team_members"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "team_members"."sort_order" IS NULL),
	CONSTRAINT "team_members_qualifications_json" CHECK("team_members"."qualifications" IS NULL OR json_valid("team_members"."qualifications")),
	CONSTRAINT "team_members_expertise_json" CHECK("team_members"."expertise" IS NULL OR json_valid("team_members"."expertise")),
	CONSTRAINT "team_members_is_co_founder_boolean" CHECK("team_members"."is_co_founder" IN (0, 1)),
	CONSTRAINT "team_members_is_featured_boolean" CHECK("team_members"."is_featured" IN (0, 1)),
	CONSTRAINT "team_members_qualifications_array" CHECK("team_members"."qualifications" IS NULL OR (json_valid("team_members"."qualifications") AND json_type("team_members"."qualifications") = 'array')),
	CONSTRAINT "team_members_expertise_array" CHECK("team_members"."expertise" IS NULL OR (json_valid("team_members"."expertise") AND json_type("team_members"."expertise") = 'array'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_members_slug_unique` ON `team_members` (`slug`);--> statement-breakpoint
CREATE INDEX `team_members_office_status_idx` ON `team_members` (`office_id`,`status`);--> statement-breakpoint
CREATE TABLE `pages` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`parent` text DEFAULT 'about' NOT NULL,
	`title` text NOT NULL,
	`intro` text,
	`body_html` text,
	`blocks` text,
	`show_in_nav` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pages_status_enum" CHECK("pages"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "pages_sort_order_integer" CHECK(typeof("pages"."sort_order") = 'integer' AND "pages"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "pages"."sort_order" IS NULL),
	CONSTRAINT "pages_blocks_json" CHECK("pages"."blocks" IS NULL OR json_valid("pages"."blocks")),
	CONSTRAINT "pages_show_in_nav_boolean" CHECK("pages"."show_in_nav" IN (0, 1)),
	CONSTRAINT "pages_parent_length" CHECK(length("pages"."parent") <= 20)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pages_slug_unique` ON `pages` (`slug`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`name` text NOT NULL,
	`avatar_id` text,
	`reviewed_on` text NOT NULL,
	`quote` text NOT NULL,
	`is_featured` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`avatar_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "reviews_status_enum" CHECK("reviews"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "reviews_is_featured_boolean" CHECK("reviews"."is_featured" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `reviews_status_featured_idx` ON `reviews` (`status`,`is_featured`,`reviewed_on`);--> statement-breakpoint
CREATE TABLE `success_stories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`title` text NOT NULL,
	`image_id` text,
	`is_featured` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "success_stories_status_enum" CHECK("success_stories"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "success_stories_is_featured_boolean" CHECK("success_stories"."is_featured" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `success_stories_status_featured_idx` ON `success_stories` (`status`,`is_featured`,`published_at`);--> statement-breakpoint
CREATE TABLE `ui_strings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`group` text NOT NULL,
	`label` text,
	`help` text,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ui_strings_key_length" CHECK(length("ui_strings"."key") <= 80)
);
--> statement-breakpoint
CREATE INDEX `ui_strings_group_idx` ON `ui_strings` (`group`);--> statement-breakpoint
CREATE TABLE `destination_faqs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`destination_id` text NOT NULL,
	`question` text NOT NULL,
	`answer_html` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`destination_id`) REFERENCES `destinations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "destination_faqs_sort_order_integer" CHECK(typeof("destination_faqs"."sort_order") = 'integer' AND "destination_faqs"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "destination_faqs"."sort_order" IS NULL)
);
--> statement-breakpoint
CREATE TABLE `destinations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`country_code` text,
	`tagline` text,
	`fact_pill` text,
	`overview_html` text,
	`academic_html` text,
	`work_html` text,
	`is_featured` integer DEFAULT false NOT NULL,
	`has_page` integer DEFAULT true NOT NULL,
	`highlights` text,
	`why` text,
	`checklist` text,
	`intakes` text,
	`migration` text,
	`costs` text,
	`help` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "destinations_status_enum" CHECK("destinations"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "destinations_sort_order_integer" CHECK(typeof("destinations"."sort_order") = 'integer' AND "destinations"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "destinations"."sort_order" IS NULL),
	CONSTRAINT "destinations_is_featured_boolean" CHECK("destinations"."is_featured" IN (0, 1)),
	CONSTRAINT "destinations_has_page_boolean" CHECK("destinations"."has_page" IN (0, 1)),
	CONSTRAINT "destinations_highlights_json" CHECK("destinations"."highlights" IS NULL OR json_valid("destinations"."highlights")),
	CONSTRAINT "destinations_why_json" CHECK("destinations"."why" IS NULL OR json_valid("destinations"."why")),
	CONSTRAINT "destinations_checklist_json" CHECK("destinations"."checklist" IS NULL OR json_valid("destinations"."checklist")),
	CONSTRAINT "destinations_intakes_json" CHECK("destinations"."intakes" IS NULL OR json_valid("destinations"."intakes")),
	CONSTRAINT "destinations_migration_json" CHECK("destinations"."migration" IS NULL OR json_valid("destinations"."migration")),
	CONSTRAINT "destinations_costs_json" CHECK("destinations"."costs" IS NULL OR json_valid("destinations"."costs")),
	CONSTRAINT "destinations_help_json" CHECK("destinations"."help" IS NULL OR json_valid("destinations"."help"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `destinations_slug_unique` ON `destinations` (`slug`);--> statement-breakpoint
CREATE INDEX `destinations_status_sort_idx` ON `destinations` (`status`,`sort_order`);--> statement-breakpoint
CREATE TABLE `service_faqs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`service_id` text NOT NULL,
	`question` text NOT NULL,
	`answer_html` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "service_faqs_sort_order_integer" CHECK(typeof("service_faqs"."sort_order") = 'integer' AND "service_faqs"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "service_faqs"."sort_order" IS NULL)
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`office_scope` text DEFAULT 'both' NOT NULL,
	`summary` text,
	`intro_html` text,
	`steps` text,
	`facts` text,
	`documents` text,
	`tone` text,
	`is_featured` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "services_status_enum" CHECK("services"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "services_sort_order_integer" CHECK(typeof("services"."sort_order") = 'integer' AND "services"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "services"."sort_order" IS NULL),
	CONSTRAINT "services_category_enum" CHECK("services"."category" IN ('education', 'study_abroad', 'test_prep', 'migration')),
	CONSTRAINT "services_office_scope_enum" CHECK("services"."office_scope" IN ('both', 'au', 'np')),
	CONSTRAINT "services_steps_json" CHECK("services"."steps" IS NULL OR json_valid("services"."steps")),
	CONSTRAINT "services_facts_json" CHECK("services"."facts" IS NULL OR json_valid("services"."facts")),
	CONSTRAINT "services_documents_json" CHECK("services"."documents" IS NULL OR json_valid("services"."documents")),
	CONSTRAINT "services_is_featured_boolean" CHECK("services"."is_featured" IN (0, 1)),
	CONSTRAINT "services_tone_length" CHECK(length("services"."tone") <= 20)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `services_slug_unique` ON `services` (`slug`);--> statement-breakpoint
CREATE INDEX `services_category_status_idx` ON `services` (`category`,`status`);--> statement-breakpoint
CREATE INDEX `services_scope_status_idx` ON `services` (`office_scope`,`status`);--> statement-breakpoint
CREATE TABLE `course_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "course_categories_sort_order_integer" CHECK(typeof("course_categories"."sort_order") = 'integer' AND "course_categories"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "course_categories"."sort_order" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_categories_slug_unique` ON `course_categories` (`slug`);--> statement-breakpoint
CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`institution_id` text NOT NULL,
	`destination_id` text,
	`country` text,
	`qualification_level` text,
	`category_id` text,
	`duration_months` integer,
	`duration_label` text,
	`intakes` text,
	`tuition_fee_min` integer,
	`tuition_fee_max` integer,
	`tuition_currency` text,
	`description_html` text,
	`entry_requirements_html` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`institution_id`) REFERENCES `institutions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`destination_id`) REFERENCES `destinations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `course_categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "courses_status_enum" CHECK("courses"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "courses_sort_order_integer" CHECK(typeof("courses"."sort_order") = 'integer' AND "courses"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "courses"."sort_order" IS NULL),
	CONSTRAINT "courses_qualification_level_enum" CHECK("courses"."qualification_level" IN ('foundation', 'english_language', 'certificate', 'diploma', 'advanced_diploma', 'bachelor', 'graduate_certificate', 'graduate_diploma', 'master', 'doctorate')),
	CONSTRAINT "courses_duration_months_integer" CHECK(typeof("courses"."duration_months") = 'integer' AND "courses"."duration_months" BETWEEN -2147483648 AND 2147483647 OR "courses"."duration_months" IS NULL),
	CONSTRAINT "courses_intakes_json" CHECK("courses"."intakes" IS NULL OR json_valid("courses"."intakes")),
	CONSTRAINT "courses_tuition_currency_length" CHECK(length("courses"."tuition_currency") <= 3),
	CONSTRAINT "courses_tuition_fee_min_decimal" CHECK("courses"."tuition_fee_min" IS NULL OR (typeof("courses"."tuition_fee_min") = 'integer' AND "courses"."tuition_fee_min" BETWEEN -999999999999 AND 999999999999)),
	CONSTRAINT "courses_tuition_fee_max_decimal" CHECK("courses"."tuition_fee_max" IS NULL OR (typeof("courses"."tuition_fee_max") = 'integer' AND "courses"."tuition_fee_max" BETWEEN -999999999999 AND 999999999999)),
	CONSTRAINT "courses_intakes_array" CHECK("courses"."intakes" IS NULL OR (json_valid("courses"."intakes") AND json_type("courses"."intakes") = 'array'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `courses_slug_unique` ON `courses` (`slug`);--> statement-breakpoint
CREATE INDEX `courses_institution_idx` ON `courses` (`institution_id`);--> statement-breakpoint
CREATE INDEX `courses_destination_level_category_idx` ON `courses` (`destination_id`,`qualification_level`,`category_id`);--> statement-breakpoint
CREATE TABLE `institution_images` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`institution_id` text NOT NULL,
	`media_id` text NOT NULL,
	`caption` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`institution_id`) REFERENCES `institutions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "institution_images_sort_order_integer" CHECK(typeof("institution_images"."sort_order") = 'integer' AND "institution_images"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "institution_images"."sort_order" IS NULL)
);
--> statement-breakpoint
CREATE TABLE `institutions` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`logo_id` text,
	`destination_id` text,
	`country` text,
	`city` text,
	`website_url` text,
	`description_html` text,
	`is_partner` integer DEFAULT false NOT NULL,
	`is_featured` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`logo_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`destination_id`) REFERENCES `destinations`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "institutions_status_enum" CHECK("institutions"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "institutions_sort_order_integer" CHECK(typeof("institutions"."sort_order") = 'integer' AND "institutions"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "institutions"."sort_order" IS NULL),
	CONSTRAINT "institutions_is_partner_boolean" CHECK("institutions"."is_partner" IN (0, 1)),
	CONSTRAINT "institutions_is_featured_boolean" CHECK("institutions"."is_featured" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `institutions_slug_unique` ON `institutions` (`slug`);--> statement-breakpoint
CREATE INDEX `institutions_destination_status_idx` ON `institutions` (`destination_id`,`status`);--> statement-breakpoint
CREATE TABLE `test_prep_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`course_id` text NOT NULL,
	`batch_name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`schedule_days` text,
	`start_time` text,
	`end_time` text,
	`mode` text DEFAULT 'in_person' NOT NULL,
	`trainer_id` text,
	`total_seats` integer NOT NULL,
	`seats_taken` integer DEFAULT 0 NOT NULL,
	`fee` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`notes` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`course_id`) REFERENCES `test_prep_courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`trainer_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "test_prep_batches_schedule_days_json" CHECK("test_prep_batches"."schedule_days" IS NULL OR json_valid("test_prep_batches"."schedule_days")),
	CONSTRAINT "test_prep_batches_mode_enum" CHECK("test_prep_batches"."mode" IN ('in_person', 'online', 'hybrid')),
	CONSTRAINT "test_prep_batches_total_seats_integer" CHECK(typeof("test_prep_batches"."total_seats") = 'integer' AND "test_prep_batches"."total_seats" BETWEEN -2147483648 AND 2147483647 OR "test_prep_batches"."total_seats" IS NULL),
	CONSTRAINT "test_prep_batches_seats_taken_integer" CHECK(typeof("test_prep_batches"."seats_taken") = 'integer' AND "test_prep_batches"."seats_taken" BETWEEN -2147483648 AND 2147483647 OR "test_prep_batches"."seats_taken" IS NULL),
	CONSTRAINT "test_prep_batches_status_enum" CHECK("test_prep_batches"."status" IN ('open', 'filling_fast', 'full', 'closed', 'completed')),
	CONSTRAINT "test_prep_batches_fee_decimal" CHECK("test_prep_batches"."fee" IS NULL OR (typeof("test_prep_batches"."fee") = 'integer' AND "test_prep_batches"."fee" BETWEEN -999999999999 AND 999999999999)),
	CONSTRAINT "test_prep_batches_schedule_days_array" CHECK("test_prep_batches"."schedule_days" IS NULL OR (json_valid("test_prep_batches"."schedule_days") AND json_type("test_prep_batches"."schedule_days") = 'array')),
	CONSTRAINT "test_prep_batches_seats_fit" CHECK("test_prep_batches"."seats_taken" <= "test_prep_batches"."total_seats")
);
--> statement-breakpoint
CREATE INDEX `test_prep_batches_course_start_idx` ON `test_prep_batches` (`course_id`,`start_date`);--> statement-breakpoint
CREATE TABLE `test_prep_courses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`test_type` text NOT NULL,
	`name` text NOT NULL,
	`office_id` text,
	`summary` text,
	`description_html` text,
	`syllabus` text,
	`hero_image_id` text,
	`default_fee` integer,
	`fee_currency` text DEFAULT 'NPR' NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`hero_image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "test_prep_courses_status_enum" CHECK("test_prep_courses"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "test_prep_courses_sort_order_integer" CHECK(typeof("test_prep_courses"."sort_order") = 'integer' AND "test_prep_courses"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "test_prep_courses"."sort_order" IS NULL),
	CONSTRAINT "test_prep_courses_test_type_enum" CHECK("test_prep_courses"."test_type" IN ('ielts', 'pte')),
	CONSTRAINT "test_prep_courses_syllabus_json" CHECK("test_prep_courses"."syllabus" IS NULL OR json_valid("test_prep_courses"."syllabus")),
	CONSTRAINT "test_prep_courses_fee_currency_length" CHECK(length("test_prep_courses"."fee_currency") <= 3),
	CONSTRAINT "test_prep_courses_default_fee_decimal" CHECK("test_prep_courses"."default_fee" IS NULL OR (typeof("test_prep_courses"."default_fee") = 'integer' AND "test_prep_courses"."default_fee" BETWEEN -999999999999 AND 999999999999))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `test_prep_courses_slug_unique` ON `test_prep_courses` (`slug`);--> statement-breakpoint
CREATE TABLE `test_prep_registrations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`batch_id` text NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`notes` text,
	`status` text DEFAULT 'registered' NOT NULL,
	`source_page` text,
	`ip_hash` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `test_prep_batches`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "test_prep_registrations_status_enum" CHECK("test_prep_registrations"."status" IN ('registered', 'attended', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE `event_registrations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`event_id` text NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`attendees` integer DEFAULT 1 NOT NULL,
	`notes` text,
	`status` text DEFAULT 'registered' NOT NULL,
	`source_page` text,
	`ip_hash` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "event_registrations_attendees_integer" CHECK(typeof("event_registrations"."attendees") = 'integer' AND "event_registrations"."attendees" BETWEEN -2147483648 AND 2147483647 OR "event_registrations"."attendees" IS NULL),
	CONSTRAINT "event_registrations_status_enum" CHECK("event_registrations"."status" IN ('registered', 'attended', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_registrations_event_email_idx` ON `event_registrations` (`event_id`,lower("email"));--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`event_type` text NOT NULL,
	`office_id` text,
	`summary` text,
	`description_html` text,
	`cover_image_id` text,
	`starts_at` text NOT NULL,
	`ends_at` text,
	`is_online` integer DEFAULT false NOT NULL,
	`online_url` text,
	`venue_name` text,
	`venue_address` text,
	`maps_embed_url` text,
	`capacity` integer,
	`registration_enabled` integer DEFAULT true NOT NULL,
	`registration_deadline` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cover_image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "events_status_enum" CHECK("events"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "events_sort_order_integer" CHECK(typeof("events"."sort_order") = 'integer' AND "events"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "events"."sort_order" IS NULL),
	CONSTRAINT "events_event_type_enum" CHECK("events"."event_type" IN ('seminar', 'education_fair', 'webinar', 'workshop', 'info_session')),
	CONSTRAINT "events_is_online_boolean" CHECK("events"."is_online" IN (0, 1)),
	CONSTRAINT "events_capacity_integer" CHECK(typeof("events"."capacity") = 'integer' AND "events"."capacity" BETWEEN -2147483648 AND 2147483647 OR "events"."capacity" IS NULL),
	CONSTRAINT "events_registration_enabled_boolean" CHECK("events"."registration_enabled" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_slug_unique` ON `events` (`slug`);--> statement-breakpoint
CREATE INDEX `events_office_starts_idx` ON `events` (`office_id`,`starts_at`);--> statement-breakpoint
CREATE TABLE `post_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "post_categories_sort_order_integer" CHECK(typeof("post_categories"."sort_order") = 'integer' AND "post_categories"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "post_categories"."sort_order" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `post_categories_slug_unique` ON `post_categories` (`slug`);--> statement-breakpoint
CREATE TABLE `post_tags` (
	`post_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`post_id`, `tag_id`),
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `post_tags_tag_idx` ON `post_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `posts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`excerpt` text,
	`body_html` text,
	`banner_image_id` text,
	`category_id` text,
	`office_id` text,
	`destination_id` text,
	`author_id` text,
	`author_display_name` text,
	`reading_minutes` integer,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`banner_image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `post_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`destination_id`) REFERENCES `destinations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "posts_status_enum" CHECK("posts"."status" IN ('draft', 'published', 'archived')),
	CONSTRAINT "posts_sort_order_integer" CHECK(typeof("posts"."sort_order") = 'integer' AND "posts"."sort_order" BETWEEN -2147483648 AND 2147483647 OR "posts"."sort_order" IS NULL),
	CONSTRAINT "posts_reading_minutes_integer" CHECK(typeof("posts"."reading_minutes") = 'integer' AND "posts"."reading_minutes" BETWEEN -2147483648 AND 2147483647 OR "posts"."reading_minutes" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posts_slug_unique` ON `posts` (`slug`);--> statement-breakpoint
CREATE INDEX `posts_status_published_idx` ON `posts` (`status`,"published_at" desc);--> statement-breakpoint
CREATE INDEX `posts_category_status_idx` ON `posts` (`category_id`,`status`);--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_slug_unique` ON `tags` (`slug`);--> statement-breakpoint
CREATE TABLE `consultations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`reference_code` text NOT NULL,
	`office_id` text,
	`service_id` text,
	`preferred_date` text,
	`preferred_time` text,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`preferred_contact_method` text,
	`notes` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`assigned_to` text,
	`internal_notes` text,
	`confirmed_at` text,
	`source_page` text,
	`ip_hash` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "consultations_preferred_contact_method_enum" CHECK("consultations"."preferred_contact_method" IN ('email', 'phone', 'whatsapp')),
	CONSTRAINT "consultations_status_enum" CHECK("consultations"."status" IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `consultations_reference_code_unique` ON `consultations` (`reference_code`);--> statement-breakpoint
CREATE INDEX `consultations_office_status_date_idx` ON `consultations` (`office_id`,`status`,`preferred_date`);--> statement-breakpoint
CREATE TABLE `enquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_by` text,
	`reference_code` text NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`current_location` text,
	`destination_id` text,
	`service_id` text,
	`office_id` text,
	`message` text,
	`source_page` text,
	`referrer` text,
	`utm_source` text,
	`utm_medium` text,
	`utm_campaign` text,
	`status` text DEFAULT 'new' NOT NULL,
	`assigned_to` text,
	`internal_notes` text,
	`ip_hash` text,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`destination_id`) REFERENCES `destinations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`office_id`) REFERENCES `offices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "enquiries_status_enum" CHECK("enquiries"."status" IN ('new', 'in_progress', 'contacted', 'converted', 'closed', 'spam'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `enquiries_reference_code_unique` ON `enquiries` (`reference_code`);--> statement-breakpoint
CREATE INDEX `enquiries_office_status_created_idx` ON `enquiries` (`office_id`,`status`,"created_at" desc);--> statement-breakpoint
CREATE TABLE `redirects` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	`created_by` text,
	`updated_by` text,
	`from_path` text NOT NULL,
	`to_path` text NOT NULL,
	`status_code` integer DEFAULT 301 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`note` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "redirects_status_code_integer" CHECK(typeof("redirects"."status_code") = 'integer' AND "redirects"."status_code" BETWEEN -2147483648 AND 2147483647 OR "redirects"."status_code" IS NULL),
	CONSTRAINT "redirects_is_active_boolean" CHECK("redirects"."is_active" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `redirects_from_path_unique` ON `redirects` (`from_path`);--> statement-breakpoint
CREATE UNIQUE INDEX `redirects_from_path_idx` ON `redirects` (`from_path`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "settings_value_json" CHECK("settings"."value" IS NULL OR json_valid("settings"."value")),
	CONSTRAINT "settings_key_length" CHECK(length("settings"."key") <= 80)
);
