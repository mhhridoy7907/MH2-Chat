# MH2 Chat

### A Modern Real-Time Messaging Platform

<p align="center">
  <strong>Connect • Communicate • Stay Connected</strong>
</p>

<p align="center">
  A modern messaging platform built with web technologies, Firebase and Node.js, featuring account management, OTP authentication, real-time communication and a dedicated administration system.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Project-MH2%20Chat-blue?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Status-Active%20Development-orange?style=for-the-badge" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" />
</p>

---

## 🌐 Live Application

| Service | URL |
|---|---|
| MH2 Chat | https://mh2chat.web.app |
| Backend API | https://mh2chat.vercel.app |
| Firebase Console | https://console.firebase.google.com/project/mh2chat |

*The backend API is undergoing deployment verification.*

## 📖 About MH2 Chat

**MH2 Chat** is a modern web-based messaging application designed to provide users with a convenient and organized communication experience.

The project focuses on secure account management, email-based verification, real-time messaging architecture, user privacy and centralized administration.

Unlike a simple chat interface, MH2 Chat is designed with a separate account management system, chat database and administrative backend.

The goal is to build an independent messaging ecosystem with a modern user experience and a scalable backend architecture.

## ✨ Features

### 👤 Account Management
- User registration with personal information.
- Email-based account verification.
- 6-digit OTP verification.
- Secure password hashing using bcrypt.
- User login and session management.
- Forgot password and password reset.
- Administrative account approval workflow.

### 💬 Messaging System

Planned and developing communication features include:

- Private messaging.
- Group conversations.
- Text and emoji messages.
- Image and media sharing.
- Voice message support.
- Reply and forward messages.
- Message delivery and read indicators.
- Typing indicators.
- Online and offline status.
- Last seen information.
- Message search and management.

### 📱 Status & User Profiles
- Custom user profiles.
- Profile pictures.
- Online/offline presence.
- 24-hour status and stories.
- User blocking and deletion controls.
- Privacy-focused profile access.

### 🔔 Notifications
- Message notifications.
- Notification sounds.
- Real-time activity updates.
- Administrative notifications.
- Account-related notifications.

### 🛡️ Administration System

MH2 Chat includes a separate administration application designed for centralized management.

Administrative capabilities include:

- User account management.
- Registration approval and rejection.
- Account restrictions.
- User and group management.
- Report management.
- Blocked user management.
- Login and activity monitoring.
- Chat and media management.
- Administrative notifications.

**Security principle:** Administrative authorization must be validated by the backend, not just by frontend JavaScript.

### 🔐 Security & Privacy
- Password hashing with bcrypt.
- OTP-based verification.
- Backend-controlled authentication.
- Server-side authorization.
- Separate account and chat databases.
- API-based communication.
- Rate limiting.
- Protected environment variables.
- Controlled access to private user information.

---

## 🏗️ System Architecture

MH2 Chat uses a separated architecture to organize account management and messaging data.

```text
                  MH2 CHAT
                      |
          +-----------+-----------+
          |                       |
      USER APP                ADMIN APP
          |                       |
          +-----------+-----------+
                      |
                  VERCEL API
                      |
             +--------+--------+
             |                 |
       ACCOUNT API          CHAT API
             |                 |
             v                 v
      ACCOUNT DATABASE    CHAT DATABASE
             |                 |
       Authentication     Messages
       Registration       Profiles
       Passwords          Groups
       OTP                 Status
       Sessions            Reports
```

### Database Architecture

| Database | Responsibility |
|---|---|
| `mh2chat-server2-account-mng` | Registration, passwords, OTP and sessions |
| `mh2chat` | User profiles, messages, groups and status |

Keeping account-related information separate from chat-related information helps organize the backend and access-control responsibilities.

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | UI and styling |
| JavaScript | Frontend functionality |
| Node.js | Backend runtime |
| Firebase Realtime Database | Real-time data storage |
| Firebase Admin SDK | Server-side database access |
| Firebase Hosting | Frontend deployment |
| Vercel | Backend API deployment |
| bcryptjs | Password hashing |
| Google Apps Script | Email OTP delivery |

## 📂 Project Structure

```text
MH2-CHAT/
│
├── app/
│   ├── index.html
│   ├── assets/
│   ├── package.json
│   ├── vercel.json
│   │
│   ├── api/
│   │   ├── account.js
│   │   ├── chat.js
│   │   └── _lib/
│   │       ├── chat-token.js
│   │       ├── email-config.js
│   │       └── server.js
│   │
│   └── ...
│
├── admin/
│   └── ...
│
└── README.md
```

*The structure above represents the known application and backend organization; additional files may exist.*

## ⚙️ Backend Configuration

The backend uses Node.js with ES modules.

Main dependencies:

```bash
npm install
```

Important packages:

```bash
npm install firebase-admin bcryptjs
```

### Environment Variables

Configure the following secrets in Vercel:

| Variable | Description |
|---|---|
| `SA_ACCOUNT` | Account Firebase service account JSON |
| `SA_CHAT` | Chat Firebase service account JSON |
| `CHAT_ADMIN_UID` | Authorized administrator identifier |

Never commit service account credentials, private keys or other sensitive configuration to GitHub.

### Backend Deployment

```bash
npx vercel --prod
```

### Frontend Deployment

```bash
firebase deploy --only hosting
```

## 🔑 Authentication Workflow

The intended registration workflow:

1. A user submits registration information.
2. The system initiates email verification.
3. A 6-digit OTP is sent to the registered email.
4. The backend validates the OTP.
5. The account enters the administrative approval workflow.
6. Approved users can access their accounts.

Login and password recovery also use backend-controlled authentication processes.

*The complete OTP and administrative approval sequence is still being refined.*

## 🔒 Privacy & Security Philosophy

MH2 Chat is designed around the following principles:

- Never store passwords as plain text.
- Keep sensitive credentials on the server.
- Validate authorization on the backend.
- Separate account and messaging data.
- Restrict access to private information.
- Protect API endpoints against unauthorized requests.
- Avoid exposing administrative credentials in public frontend code.

**Note:** Backend authorization and password hashing do not automatically mean end-to-end encryption. E2EE should only be claimed after implementing and verifying it.

## 🚀 Development Status

MH2 Chat is an actively developing project.

| Component | Status |
|---|---|
| User application | Under development |
| Account management API | Implemented, undergoing verification |
| OTP email workflow | Under development |
| Password hashing | Implemented |
| Login and session API | Implemented |
| Password recovery API | Implemented |
| Firebase integration | Configured |
| Vercel deployment | Configured, API verification ongoing |
| Administration application | Under development |
| Real-time messaging features | Development in progress |
| Advanced privacy controls | Ongoing |

## 🎯 Future Goals

- Complete private and group messaging.
- Improve real-time communication.
- Enhance account approval and security.
- Expand administrative tools.
- Improve media sharing.
- Develop installable mobile experiences.
- Optimize performance and reliability.
- Introduce additional privacy features.

## 🤝 Contributions

Contributions, suggestions, bug reports and feature requests are welcome.

If you find an issue or have an idea to improve MH2 Chat:

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Submit a Pull Request.

Please avoid submitting credentials, private keys or sensitive user information.

## 📜 License

This project is distributed under the MIT License.

See the `LICENSE` file for more information.

---

## 👨‍💻 Developer

**MH2 HRIDOY**

Creator and Developer of MH2 Chat.

GitHub: [@mhhridoy7907](https://github.com/mhhridoy7907)

---



<p align="center">
  <strong>MH2 CHAT</strong>
  <br/>
  Built with technology, designed for communication.
  <br/>
  <sub>© 2026 MH2 HRIDOY. All rights reserved.</sub>
</p>
