"""Opt-in React + Django integration test. Run manage.py test resources.sprint2_ui."""
import os
import secrets
import shutil
import subprocess
from io import StringIO
from tempfile import TemporaryDirectory

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import LiveServerTestCase, override_settings
from PIL import Image

from resources.management.commands.seed_data import create_sample_pdf
from resources.models import DigitalResource


class SprintTwoReactTests(LiveServerTestCase):
    host = "127.0.0.1"

    def test_react_against_django(self):
        node = shutil.which("node")
        frontend = settings.BASE_DIR / "frontend"
        vitest = frontend / "node_modules/vitest/vitest.mjs"
        self.assertTrue(node and vitest.exists(), "Install Node.js and run npm ci in frontend.")
        root = self.enterContext(TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=root))
        call_command("seed_data", sprint2=True, stdout=StringIO())
        password = secrets.token_urlsafe(18)
        for name in ("admin", "member1", "researcher", "librarian1"):
            user = get_user_model().objects.get(username="seed_" + name)
            user.set_password(password)
            user.save(update_fields=["password"])
        book = DigitalResource.objects.get(access_policy="confidential")
        with open(os.path.join(root, "demo.pdf"), "wb") as pdf:
            pdf.write(create_sample_pdf("Integration demo"))
        Image.new("RGB", (100, 150), "navy").save(os.path.join(root, "demo.png"))
        subprocess.run(
            [node, str(vitest), "run", "--config", "vite.config.cjs", "SprintTwo.live.test.jsx"],
            cwd=frontend, check=True, timeout=120,
            env=dict(os.environ, SPRINT2_URL=self.live_server_url, SPRINT2_PASSWORD=password,
                     SPRINT2_BOOK=str(book.pk), SPRINT2_MEDIA=root, DEBUG_PRINT_LIMIT="600"),
        )
