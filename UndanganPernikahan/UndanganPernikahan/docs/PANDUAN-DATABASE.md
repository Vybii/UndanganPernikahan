# Panduan Database (MySQL / MariaDB)

## cPanel
1. Buka **MySQL® Databases**, buat database baru.
2. Buat user baru + password.
3. **Add User To Database**: pilih user dan database tadi, beri **ALL PRIVILEGES**.
4. Isi Environment Variables: `DB_HOST=localhost`, `DB_PORT=3306`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
   (nama lengkap, biasanya berawalan nama akun cPanel).

Tabel dibuat otomatis saat server pertama jalan (`DB_AUTO_INIT=true`).
Kalau mau manual: jalankan isi `server/schema.sql` di phpMyAdmin (tab SQL), lalu set `DB_AUTO_INIT=false`.
