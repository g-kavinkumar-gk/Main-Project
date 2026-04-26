from flask import Flask, render_template, request, jsonify, session, send_from_directory
from flask_socketio import SocketIO, emit, join_room, leave_room
import sqlite3
import os
import uuid
import datetime
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash
from database import DB_NAME
from utils import encrypt_message, decrypt_message, embed_message_in_image, extract_message_from_image
import urllib.request

app = Flask(__name__)
app.config['SECRET_KEY'] = 'your_secret_key_here' # Change this in production
app.config['UPLOAD_FOLDER'] = 'static/uploads'
app.config['PERMANENT_SESSION_LIFETIME'] = datetime.timedelta(days=7) # Maintain login for 7 days
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
# ... (existing config)
# Initialize SocketIO. allowing all origins for development
socketio = SocketIO(app, cors_allowed_origins="*")
# ... (rest of imports/config)
def get_db_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn
@app.route('/')
def index():
    return render_template('index.html')
# --- Authentication API ---
@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    user_id = data.get('user_id')
    display_name = data.get('display_name')
    password = data.get('password')
    
    if not user_id or not password:
        return jsonify({'error': 'Missing fields'}), 400
        
    hashed_password = generate_password_hash(password)
    
    try:
        conn = get_db_connection()
        conn.execute('INSERT INTO users (user_id, display_name, password_hash) VALUES (?, ?, ?)',
                     (user_id, display_name, hashed_password))
        conn.commit()
        conn.close()
        return jsonify({'message': 'User registered successfully'})
    except sqlite3.IntegrityError:
        return jsonify({'error': 'User ID already exists'}), 409
@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    user_id = data.get('user_id')
    password = data.get('password')
    
    conn = get_db_connection()
    user = conn.execute('SELECT * FROM users WHERE user_id = ?', (user_id,)).fetchone()
    conn.close()
    
    if user and check_password_hash(user['password_hash'], password):
        session.permanent = True
        session['user_id'] = user['user_id']
        
        return jsonify({
            'message': 'Login successful',
            'user': {
                'id': user['id'],
                'user_id': user['user_id'],
                'display_name': user['display_name']
            }
        })
    else:
        return jsonify({'error': 'Invalid credentials'}), 401

@app.route('/api/check_session', methods=['GET'])
def check_session():
    if 'user_id' in session:
        conn = get_db_connection()
        user = conn.execute('SELECT id, user_id, display_name FROM users WHERE user_id = ?', 
                            (session['user_id'],)).fetchone()
        conn.close()
        
        if user:
            return jsonify({
                'logged_in': True,
                'user': dict(user)
            })
            
    return jsonify({'logged_in': False}), 401

@app.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'message': 'Logged out successfully'})
@app.route('/api/users', methods=['GET'])
def get_users():
    conn = get_db_connection()
    users = conn.execute('SELECT user_id, display_name FROM users').fetchall()
    conn.close()
    return jsonify([dict(user) for user in users])

@app.route('/api/recent_chats', methods=['GET'])
def get_recent_chats():
    current_user_id = request.args.get('current_user_id')
    if not current_user_id:
        return jsonify({'error': 'Missing user id'}), 400
        
    conn = get_db_connection()
    # Find all users who have exchanged messages with current_user_id
    users = conn.execute('''
        SELECT DISTINCT u.user_id, u.display_name 
        FROM users u
        JOIN messages m ON (m.sender_id = u.user_id AND m.receiver_id = ?) 
                        OR (m.receiver_id = u.user_id AND m.sender_id = ?)
        WHERE u.user_id != ?
    ''', (current_user_id, current_user_id, current_user_id)).fetchall()
    conn.close()
    return jsonify([dict(user) for user in users])

@app.route('/api/search_users', methods=['GET'])
def search_users():
    query = request.args.get('q', '')
    current_user_id = request.args.get('current_user_id')
    
    if not query:
        return jsonify([])
        
    conn = get_db_connection()
    if query.startswith('@'):
        search_term = query[1:] + '%'
        users = conn.execute('''
            SELECT user_id, display_name FROM users 
            WHERE user_id LIKE ? AND user_id != ?
            LIMIT 10
        ''', (search_term, current_user_id)).fetchall()
    else:
        search_term = '%' + query + '%'
        users = conn.execute('''
            SELECT user_id, display_name FROM users 
            WHERE (display_name LIKE ? OR user_id LIKE ?) AND user_id != ?
            LIMIT 10
        ''', (search_term, search_term, current_user_id)).fetchall()
    conn.close()
    return jsonify([dict(user) for user in users])

@app.route('/api/settings/profile', methods=['POST'])
def update_profile():
    data = request.json
    user_id = data.get('user_id')
    new_name = data.get('display_name')
    
    if not user_id or not new_name:
        return jsonify({'error': 'Missing fields'}), 400
        
    conn = get_db_connection()
    conn.execute('UPDATE users SET display_name = ? WHERE user_id = ?', (new_name, user_id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Profile updated successfully'})

@app.route('/api/settings/security', methods=['POST'])
def update_security():
    data = request.json
    user_id = data.get('user_id')
    old_password = data.get('old_password')
    new_password = data.get('new_password')
    
    if not user_id or not old_password or not new_password:
        return jsonify({'error': 'Missing fields'}), 400
        
    conn = get_db_connection()
    user = conn.execute('SELECT * FROM users WHERE user_id = ?', (user_id,)).fetchone()
    
    if user and check_password_hash(user['password_hash'], old_password):
        hashed_password = generate_password_hash(new_password)
        conn.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', (hashed_password, user_id))
        conn.commit()
        conn.close()
        return jsonify({'message': 'Password updated successfully'})
    else:
        conn.close()
        return jsonify({'error': 'Incorrect current password'}), 401

@app.route('/api/history/<other_user_id>', methods=['GET'])
def get_chat_history(other_user_id):
    current_user_id = request.args.get('current_user_id') # In real app, get from session/token
    
    conn = get_db_connection()
    messages = conn.execute('''
        SELECT * FROM messages 
        WHERE (sender_id = ? AND receiver_id = ?) 
           OR (sender_id = ? AND receiver_id = ?)
        ORDER BY timestamp ASC
    ''', (current_user_id, other_user_id, other_user_id, current_user_id)).fetchall()
    conn.close()
    
    result = []
    for msg in messages:
        msg_dict = dict(msg)
        # Decrypt content if it's text and not deleted
        if msg_dict['content'] and not msg_dict['is_deleted']:
            msg_dict['content'] = decrypt_message(msg_dict['content'])
        
        result.append(msg_dict)
        
    return jsonify(result)
# --- File Upload & Steganography ---
@app.route('/api/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No file part'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400
        
    filename = secure_filename(str(uuid.uuid4()) + "_" + file.filename)
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    file.save(filepath)
    
    return jsonify({'filename': filename, 'url': f'/static/uploads/{filename}'})
@app.route('/api/stego_encrypt', methods=['POST'])
def stego_encrypt():
    if 'image' not in request.files:
        return jsonify({'error': 'No image provided'}), 400
    
    image = request.files['image']
    message = request.form.get('message', '')
    
    if not message:
        return jsonify({'error': 'No message provided'}), 400
    # Save original temporarily
    temp_filename = secure_filename(str(uuid.uuid4()) + "_temp.png")
    temp_filepath = os.path.join(app.config['UPLOAD_FOLDER'], temp_filename)
    image.save(temp_filepath)
    
    # Create output filename
    output_filename = "stego_" + secure_filename(str(uuid.uuid4()) + ".png")
    output_filepath = os.path.join(app.config['UPLOAD_FOLDER'], output_filename)
    
    try:
        embed_message_in_image(temp_filepath, message, output_filepath)
        os.remove(temp_filepath) # Cleanup temp
        return jsonify({'filename': output_filename, 'url': f'/static/uploads/{output_filename}'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/stego_encrypt_ai', methods=['POST'])
def stego_encrypt_ai():
    message = request.form.get('message', '')
    
    if not message:
        return jsonify({'error': 'No message provided'}), 400
        
    # Download random image
    temp_filename = secure_filename(str(uuid.uuid4()) + "_temp.jpg")
    temp_filepath = os.path.join(app.config['UPLOAD_FOLDER'], temp_filename)
    
    try:
        req = urllib.request.Request('https://picsum.photos/600/600', headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req) as response, open(temp_filepath, 'wb') as out_file:
            out_file.write(response.read())
            
        # Create output filename
        output_filename = "stego_ai_" + secure_filename(str(uuid.uuid4()) + ".png")
        output_filepath = os.path.join(app.config['UPLOAD_FOLDER'], output_filename)
        
        embed_message_in_image(temp_filepath, message, output_filepath)
        os.remove(temp_filepath) # Cleanup temp
        
        return jsonify({'filename': output_filename, 'url': f'/static/uploads/{output_filename}'})
    except Exception as e:
        if os.path.exists(temp_filepath):
            os.remove(temp_filepath)
        return jsonify({'error': str(e)}), 500

@app.route('/api/stego_reveal', methods=['GET'])
def stego_reveal():
    filename = request.args.get('filename')
    current_user_id = request.args.get('current_user_id')
    
    if not filename or not current_user_id:
        return jsonify({'error': 'Missing filename or user id'}), 400
        
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], secure_filename(filename))
    
    if not os.path.exists(filepath):
        return jsonify({'error': 'File not found'}), 404
        
    # Security check: only original sender and receiver can reveal
    conn = get_db_connection()
    original_msg = conn.execute('''
        SELECT sender_id, receiver_id FROM messages 
        WHERE filename = ? 
        ORDER BY id ASC LIMIT 1
    ''', (filename,)).fetchone()
    conn.close()
    
    if not original_msg:
        return jsonify({'error': 'Message context not found'}), 404
        
    if current_user_id not in (original_msg['sender_id'], original_msg['receiver_id']):
        return jsonify({'error': 'Unauthorized: Only the original sender and receiver can view this secret message'}), 403
        
    extracted_msg = extract_message_from_image(filepath)
    
    if extracted_msg:
        return jsonify({'message': extracted_msg})
    else:
        return jsonify({'error': 'No hidden content found'}), 404

@app.route('/api/user_security_settings', methods=['GET'])
def get_user_security_settings():
    user_id = request.args.get('user_id')
    if not user_id:
        return jsonify({'error': 'Missing user id'}), 400
        
    conn = get_db_connection()
    user = conn.execute('SELECT stego_passcode_enabled FROM users WHERE user_id = ?', (user_id,)).fetchone()
    conn.close()
    
    if user:
        return jsonify({
            'stego_passcode_enabled': bool(user['stego_passcode_enabled'])
        })
    return jsonify({'error': 'User not found'}), 404

@app.route('/api/save_stego_settings', methods=['POST'])
def save_stego_settings():
    data = request.json
    user_id = data.get('user_id')
    enabled = data.get('enabled')
    new_passcode = data.get('passcode')
    old_passcode = data.get('old_passcode')
    
    if not user_id:
        return jsonify({'error': 'Missing user id'}), 400
        
    conn = get_db_connection()
    user = conn.execute('SELECT stego_passcode, stego_passcode_enabled FROM users WHERE user_id = ?', (user_id,)).fetchone()
    
    # Verification logic: if currently enabled, must provide correct old passcode to change it or disable it
    if user and user['stego_passcode_enabled'] and user['stego_passcode']:
        if user['stego_passcode'] != old_passcode:
            conn.close()
            return jsonify({'error': 'Incorrect current passcode'}), 403

    enabled_val = 1 if enabled else 0
    if enabled and new_passcode:
        conn.execute('UPDATE users SET stego_passcode_enabled = ?, stego_passcode = ? WHERE user_id = ?', 
                     (1, new_passcode, user_id))
    elif enabled:
        # Just toggled ON but no passcode sent yet, only update enabled if there's already a passcode
        # or wait for the update button. Actually, let's allow setting enabled but we need a passcode.
        conn.execute('UPDATE users SET stego_passcode_enabled = ? WHERE user_id = ?', 
                     (1, user_id))
    else:
        # Disabling: Clear the passcode completely
        conn.execute('UPDATE users SET stego_passcode_enabled = 0, stego_passcode = NULL WHERE user_id = ?', 
                     (user_id,))
    conn.commit()
    conn.close()
    
    return jsonify({'success': True})

@app.route('/api/verify_stego_passcode', methods=['POST'])
def verify_stego_passcode():
    data = request.json
    user_id = data.get('user_id')
    passcode = data.get('passcode')
    
    if not user_id or not passcode:
        return jsonify({'error': 'Missing data'}), 400
        
    conn = get_db_connection()
    user = conn.execute('SELECT stego_passcode FROM users WHERE user_id = ?', (user_id,)).fetchone()
    conn.close()
    
    if user and user['stego_passcode'] == passcode:
        return jsonify({'success': True})
    return jsonify({'success': False, 'error': 'Invalid passcode'}), 401

@app.route('/api/mute/toggle', methods=['POST'])
def toggle_mute():
    data = request.json
    user_id = data.get('user_id')
    muted_user_id = data.get('muted_user_id')
    
    if not user_id or not muted_user_id:
        return jsonify({'error': 'Missing data'}), 400
        
    conn = get_db_connection()
    existing = conn.execute('SELECT id FROM mutes WHERE user_id = ? AND muted_user_id = ?', 
                            (user_id, muted_user_id)).fetchone()
    
    is_muted = False
    if existing:
        conn.execute('DELETE FROM mutes WHERE user_id = ? AND muted_user_id = ?', 
                     (user_id, muted_user_id))
    else:
        conn.execute('INSERT INTO mutes (user_id, muted_user_id) VALUES (?, ?)', 
                     (user_id, muted_user_id))
        is_muted = True
    
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'is_muted': is_muted})

@app.route('/api/mute/status', methods=['GET'])
def get_mute_status():
    user_id = request.args.get('user_id')
    muted_user_id = request.args.get('muted_user_id')
    
    if not user_id or not muted_user_id:
        return jsonify({'error': 'Missing data'}), 400
        
    conn = get_db_connection()
    existing = conn.execute('SELECT id FROM mutes WHERE user_id = ? AND muted_user_id = ?', 
                            (user_id, muted_user_id)).fetchone()
    conn.close()
    
    return jsonify({'is_muted': bool(existing)})
# --- SocketIO Events ---
@socketio.on('join')
def on_join(data):
    user_id = data['user_id']
    join_room(user_id) # User joins a room named after their user_id
    print(f"User {user_id} joined.")
    emit('status', {'msg': f'User {user_id} has joined.'})
@socketio.on('send_message')
def on_send_message(data):
    sender_id = data['sender_id']
    receiver_id = data['receiver_id']
    content = data.get('content', '')
    is_file = data.get('is_file', False)
    filename = data.get('filename', None)
    is_stego = data.get('is_stego', False)
    
    # Encrypt content before storage (if it's text)
    encrypted_content = encrypt_message(content) if content else None
    
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('''
        INSERT INTO messages (sender_id, receiver_id, content, is_file, filename, is_stego) 
        VALUES (?, ?, ?, ?, ?, ?)
    ''', (sender_id, receiver_id, encrypted_content, is_file, filename, is_stego))
    conn.commit()
    msg_id = cursor.lastrowid
    conn.close()
    
    message_payload = {
        'id': msg_id,
        'sender_id': sender_id,
        'receiver_id': receiver_id,
        'content': content, # Send plain content to socket for immediate display
        'is_file': is_file,
        'filename': filename,
        'is_stego': is_stego,
        'timestamp': str(datetime.datetime.now()), # Simplified timestamp
        'status': 'sent',
        'is_starred': 0
    }
    
    # Emit to receiver
    emit('receive_message', message_payload, room=receiver_id)
    # Emit back to sender (confirm sent)
    emit('message_sent', message_payload, room=sender_id)
@socketio.on('delete_message')
def on_delete_message(data):
    msg_id = data['msg_id']
    user_id = data['user_id'] # Who is deleting
    
    conn = get_db_connection()
    # verify ownership or logic (for simplicity, valid user can delete own messages)
    cursor = conn.cursor()
    cursor.execute("UPDATE messages SET is_deleted = 1 WHERE id = ? AND sender_id = ?", (msg_id, user_id))
    conn.commit()
    
    # Get message details to notify receiver
    msg = conn.execute("SELECT receiver_id FROM messages WHERE id = ?", (msg_id,)).fetchone()
    conn.close()
    
    if msg:
        emit('message_deleted', {'msg_id': msg_id}, room=msg['receiver_id'])
        emit('message_deleted', {'msg_id': msg_id}, room=user_id)

@socketio.on('toggle_star')
def on_toggle_star(data):
    msg_id = data['msg_id']
    user_id = data['user_id']
    
    conn = get_db_connection()
    # Toggle logic
    msg = conn.execute("SELECT is_starred, sender_id, receiver_id FROM messages WHERE id = ?", (msg_id,)).fetchone()
    if msg:
        new_val = 1 if msg['is_starred'] == 0 else 0
        conn.execute("UPDATE messages SET is_starred = ? WHERE id = ?", (new_val, msg_id))
        conn.commit()
        
        # Broadcast to both users in the chat
        update_data = {'msg_id': msg_id, 'is_starred': new_val}
        emit('message_starred', update_data, room=msg['sender_id'])
        emit('message_starred', update_data, room=msg['receiver_id'])
    conn.close()

@socketio.on('clear_chat')
def on_clear_chat(data):
    current_user_id = data['current_user_id']
    other_user_id = data['other_user_id']
    
    conn = get_db_connection()
    # Mark messages as deleted for the sender (or globally as per design)
    # Here we'll mark them globally for simplicity or just for the current conversation view
    conn.execute('''
        UPDATE messages SET is_deleted = 1 
        WHERE (sender_id = ? AND receiver_id = ?) 
           OR (sender_id = ? AND receiver_id = ?)
    ''', (current_user_id, other_user_id, other_user_id, current_user_id))
    conn.commit()
    conn.close()
    
    # Notify other user if they are online
    emit('chat_cleared', {'by': current_user_id}, room=other_user_id)

@socketio.on('forward_message')
def on_forward_message(data):
    msg_id = data['msg_id']
    sender_id = data['sender_id']
    receiver_id = data['receiver_id']
    
    conn = get_db_connection()
    original_msg = conn.execute('SELECT * FROM messages WHERE id = ?', (msg_id,)).fetchone()
    
    if original_msg:
        # Create a new message based on the old one
        content = original_msg['content']
        is_file = original_msg['is_file']
        filename = original_msg['filename']
        
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO messages (sender_id, receiver_id, content, is_file, filename, is_stego) 
            VALUES (?, ?, ?, ?, ?, ?)
        ''', (sender_id, receiver_id, content, is_file, filename, 0)) # Forwarded loses stego
        conn.commit()
        new_msg_id = cursor.lastrowid
        
        # Emit to receiver
        message_payload = {
            'id': new_msg_id,
            'sender_id': sender_id,
            'receiver_id': receiver_id,
            'content': decrypt_message(content) if content and not is_file else content,
            'is_file': is_file,
            'filename': filename,
            'is_stego': 0,
            'timestamp': str(datetime.datetime.now()),
            'status': 'sent',
            'is_starred': 0
        }
        emit('receive_message', message_payload, room=receiver_id)
        emit('message_sent', message_payload, room=sender_id)
        
    conn.close()

if __name__ == '__main__':
    socketio.run(app, debug=True, port=5000)