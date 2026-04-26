# Secure Chat Application with Steganography

A real-time chat application built with Python Flask, SQLite, and Vanilla JS, focusing on security and steganography.

## Features

### 🔒 Security & Privacy
- **End-to-End Encryption Concept**: All messages are encrypted server-side before storage using industry-standard cryptography (AES/Fernet).
- **Secure Persistence**: Chat history is stored securely and retrieved only upon authenticated login.

### 🖼️ Steganography (Hidden Messages)
- **Image Embedding**: functionality to hide sensitive text messages *inside* image files.
- **Long-Press Reveal**: Received images containing hidden messages have a special interaction—**long-press** the image to reveal the secret text in a pop-up.
- **Discrete Sending**: Option to send as a regular image or a steganographic image.

### 💬 Core Chat Experience
- **Real-Time Communication**: Instant messaging powered by WebSockets (Socket.IO).
- **Message Controls**:
  - **Delete**: Remove messages for yourself or everyone.
  - **Forward**: Easily forward messages to other chats.
  - **Status Indicators**: Visual ticks for Sent, Delivered, and Read statuses.
- **Multimedia Support**: Seamlessly share images and files (up to 16MB).
- **Modern UI**: A Telegram-inspired interface featuring:
  - Dark/Light mode support.
  - Responsive layout for mobile and desktop.
  - Glassmorphism design elements.
- **User System**: 
  - Unique **User ID** and **Display Name**.
  - Contact management.

## Tech Stack
- **Backend**: Python, Flask, Flask-SocketIO, Cryptography.
- **Database**: SQLite.
- **Frontend**: HTML5, CSS3 (Custom), Vanilla JavaScript.
