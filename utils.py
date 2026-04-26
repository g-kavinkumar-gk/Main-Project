
from cryptography.fernet import Fernet
from PIL import Image
import os
import io

# Generate a key for encryption (in a real app, this should be securely managed)
# For demo purposes, we'll store it in a file or use a hardcoded key if file doesn't exist.
KEY_FILE = "secret.key"

def load_key():
    if not os.path.exists(KEY_FILE):
        key = Fernet.generate_key()
        with open(KEY_FILE, "wb") as key_file:
            key_file.write(key)
    else:
        with open(KEY_FILE, "rb") as key_file:
            key = key_file.read()
    return key

CIPHER_SUITE = Fernet(load_key())

def encrypt_message(message):
    """Encrypts a string message."""
    if not message:
        return ""
    return CIPHER_SUITE.encrypt(message.encode()).decode()

def decrypt_message(encrypted_message):
    """Decrypts an encrypted string message."""
    if not encrypted_message:
        return ""
    try:
        return CIPHER_SUITE.decrypt(encrypted_message.encode()).decode()
    except Exception:
        return "[Decryption Failed]"

# --- Steganography Functions ---

def string_to_bin(message):
    """Convert string to binary."""
    return ''.join(format(ord(i), '08b') for i in message)

def bin_to_string(binary_data):
    """Convert binary to string."""
    chars = []
    for i in range(0, len(binary_data), 8):
        byte = binary_data[i:i+8]
        if len(byte) < 8: break # Incomplete byte
        chars.append(chr(int(byte, 2)))
    return ''.join(chars)

def embed_message_in_image(image_path, message, output_path):
    """Embeds a hidden message into an image using LSB."""
    img = Image.open(image_path)
    img = img.convert("RGB") # Ensure RGB
    
    # Add a delimiter to know when the message ends
    message += "#####" 
    binary_message = string_to_bin(message)
    data_len = len(binary_message)
    
    pixels = list(img.getdata())
    new_pixels = []
    
    idx = 0
    for pixel in pixels:
        r, g, b = pixel
        
        if idx < data_len:
            # Modify Least Significant Bit of Red channel
            r = r & ~1 | int(binary_message[idx])
            idx += 1
        
        new_pixels.append((r, g, b))
        
    img.putdata(new_pixels)
    img.save(output_path)
    return output_path

def extract_message_from_image(image_path):
    """Extracts hidden message from an image."""
    try:
        img = Image.open(image_path)
        img = img.convert("RGB")
        pixels = list(img.getdata())
        
        binary_data = ""
        for pixel in pixels:
            r, _, _ = pixel
            binary_data += str(r & 1)
            
        message = bin_to_string(binary_data)
        
        # Split by delimiter
        if "#####" in message:
            return message.split("#####")[0]
        else:
            return None # No hidden message found or corrupted
    except Exception as e:
        print(f"Error extracting message: {e}")
        return None
