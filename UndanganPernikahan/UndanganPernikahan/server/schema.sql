-- Skema MySQL / MariaDB untuk Undangan Pernikahan.
-- Server membuat tabel ini otomatis saat pertama jalan (DB_AUTO_INIT=true).
-- File ini disediakan kalau Anda lebih suka menjalankannya manual lewat phpMyAdmin (tab SQL).
-- Setiap perintah diakhiri titik koma. Aman dijalankan ulang.

CREATE TABLE IF NOT EXISTS wd_guests (
  id         VARCHAR(64)  NOT NULL,
  code       VARCHAR(64)  NULL,
  payload    LONGTEXT     NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY wd_guests_code_uq (code)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wd_wishes (
  id         VARCHAR(64)  NOT NULL,
  payload    LONGTEXT     NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wd_moments (
  id         VARCHAR(64)  NOT NULL,
  payload    LONGTEXT     NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wd_visits (
  id         VARCHAR(64)  NOT NULL,
  payload    LONGTEXT     NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wd_site_content (
  id         VARCHAR(64)  NOT NULL,
  payload    LONGTEXT     NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) DEFAULT CHARSET=utf8mb4;

-- File lagu undangan (diunggah admin lewat Invitation CMS > Music)
CREATE TABLE IF NOT EXISTS wd_media (
  id           VARCHAR(128) NOT NULL,
  content_type VARCHAR(100) NULL,
  content      LONGBLOB     NOT NULL,
  updated_at   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) DEFAULT CHARSET=utf8mb4;
