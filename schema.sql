-- ResQx Database Schema
-- Database: resqx_db
CREATE DATABASE IF NOT EXISTS `resqx_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `resqx_db`;

-- Users Table
CREATE TABLE IF NOT EXISTS `users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('public','police','medical','disaster','fire') NOT NULL DEFAULT 'public',
  `badge_id` varchar(50) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `idx_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reports Table
CREATE TABLE IF NOT EXISTS `reports` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned DEFAULT NULL,
  `user_name` varchar(100) DEFAULT 'Anonymous Citizen',
  `user_phone` varchar(20) DEFAULT NULL,
  `type` varchar(50) NOT NULL,
  `target_role` enum('police','medical','disaster','fire','all') NOT NULL DEFAULT 'all',
  `description` text NOT NULL,
  `lat` decimal(10,7) DEFAULT NULL,
  `lng` decimal(10,7) DEFAULT NULL,
  `address` varchar(255) DEFAULT NULL,
  `status` enum('pending','dispatched','in_progress','resolved','cancelled') NOT NULL DEFAULT 'pending',
  `assigned_to` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_reports_user_id` (`user_id`),
  KEY `idx_reports_target_role` (`target_role`),
  KEY `idx_reports_status` (`status`),
  KEY `idx_reports_created_at` (`created_at`),
  KEY `fk_reports_assigned` (`assigned_to`),
  CONSTRAINT `fk_reports_assigned` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_reports_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Helplines Table
CREATE TABLE IF NOT EXISTS `helplines` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `category` enum('all','police','medical','disaster','fire') NOT NULL DEFAULT 'all',
  `title` varchar(100) NOT NULL,
  `number` varchar(30) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_helplines_category` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed Helplines
INSERT IGNORE INTO `helplines` (`id`, `category`, `title`, `number`, `description`) VALUES
(1, 'all', 'National Emergency Number', '112', 'All-in-one unified emergency response'),
(2, 'police', 'Police Control Room', '100', 'Immediate police assistance & safety dispatch'),
(3, 'fire', 'Fire Brigade & Rescue', '101', 'Fire emergencies, trapped rescues & hazardous incidents'),
(4, 'medical', 'Ambulance & Medical Emergency', '102', 'Medical transport, paramedics and hospital dispatch'),
(5, 'medical', 'National Health Helpline', '108', 'Emergency ambulance and critical medical response'),
(6, 'disaster', 'NDRF / National Disaster Helpline', '1078', 'Flood, earthquake, cyclone & natural disaster relief'),
(7, 'disaster', 'State Disaster Management (SDMA)', '1070', 'State-level disaster control & evacuation helpline'),
(8, 'all', 'Women Helpline', '1091', '24/7 Women distress & personal safety helpline'),
(9, 'all', 'Child Helpline', '1098', 'Immediate support for children in distress');
