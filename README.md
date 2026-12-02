# ResQx — Emergency & Safety Dashboard (PHP & MySQL / XAMPP Stack)

A lightweight emergency and personal safety dashboard built completely with **HTML, CSS, JavaScript, PHP, and MySQL (XAMPP)**, featuring Google Maps and server-side Gemini AI integration.

---

## 🛠 Tech Stack
- **Frontend**: HTML5, Responsive CSS3, Modern JavaScript (Vanilla)
- **Backend**: PHP 8+ (running on Apache via XAMPP)
- **Database**: MySQL / MariaDB (`resqx_db`)
- **APIs**:
  - **Google Gemini API** (via server-side PHP cURL in `api/chat.php`)
  - **Google Maps** (interactive maps for nearby hospitals & live GPS location tracking)

---

## 🚀 How to Run in XAMPP

1. **Start XAMPP**:
   - Open **XAMPP Control Panel**.
   - Start **Apache** and **MySQL**.

2. **Database Setup**:
   - Open [phpMyAdmin](http://localhost/phpmyadmin/).
   - Create a database named `resqx_db` (or import `schema.sql`).
   - The database comes with pre-configured emergency helplines and tables for incident reporting.

3. **Open the Project in your Browser**:
   - Navigate to: **[http://localhost/resqx-production/](http://localhost/resqx-production/)**

---

## 📂 Project Structure

```text
resqx-production/
├── api/
│   ├── chat.php        # Server-side Gemini AI safety assistant (cURL)
│   ├── config.php      # Public client configurations (Maps, model)
│   ├── health.php      # Health check for AI and MySQL database
│   └── reports.php     # REST API for SOS reports (GET/POST into MySQL)
├── css/
│   └── style.css       # Clean, extracted unified stylesheet
├── js/
│   └── app.js          # Client-side routing, Google Maps, Voice & Chat
├── index.php           # Primary PHP entry point
├── index.html          # Main single-page interface
├── config.php          # Central backend configuration & DB connection
├── schema.sql          # MySQL database schema and seed data
├── about.html          # Standalone About page
├── alerts.html         # Standalone Disaster Alerts page
├── assistant.html      # Standalone AI Assistant page
├── map.html            # Standalone Live Map & Tracking page
├── reports.html        # Standalone Incident Reports page
├── settings.html       # Standalone Settings page
├── sos.html            # Standalone SOS page
└── tips.html           # Standalone Safety Tips page
```

---

## 🛡️ Features Included
- **Google Maps on Home Screen**: Real interactive Google Map displaying emergency hospitals and centers.
- **Real-Time Live Location & Map**: Live GPS tracking with accuracy circle and Google Maps share link.
- **AI Emergency Safety Assistant**: Real-time safety advice with voice input/output and model fallbacks.
- **MySQL Incident Reporting**: Real SOS reports stored in MySQL database table `reports`.
