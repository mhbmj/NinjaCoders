from django.core.mail.backends.base import BaseEmailBackend


class ReadableConsoleBackend(BaseEmailBackend):
    """فقط برای توسعه: متن ایمیل را خوانا (نه base64) در ترمینال چاپ می‌کند."""

    def send_messages(self, email_messages):
        for message in email_messages:
            print(f"To: {', '.join(message.to)}\nSubject: {message.subject}\n\n{message.body}", flush=True)
        return len(email_messages)
