import logging
import threading
import time
import json
import urllib.request
import urllib.error

logger = logging.getLogger(__name__)

class WebhookNotifier:
    """
    Webhook notification dispatcher with background execution and exponential backoff retry.
    """
    
    @staticmethod
    def notify(alert: dict, url: str):
        """
        Dispatch the webhook notification asynchronously in a background thread.
        """
        if not url:
            return
        thread = threading.Thread(target=WebhookNotifier._dispatch_with_retry, args=(alert, url))
        thread.daemon = True
        thread.start()

    @staticmethod
    def _dispatch_with_retry(alert: dict, url: str, max_retries: int = 3):
        """
        Send POST request to the webhook URL with exponential backoff on failure.
        """
        data = json.dumps(alert).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        
        delay = 2.0  # Initial retry delay in seconds
        for attempt in range(max_retries + 1):
            try:
                req = urllib.request.Request(url, data=data, headers=headers, method="POST")
                with urllib.request.urlopen(req, timeout=10) as response:
                    if response.status in (200, 201, 202, 204):
                        logger.info(f"Webhook delivered successfully to {url} on attempt {attempt}")
                        return
                    else:
                        logger.warning(f"Webhook returned unexpected status {response.status} from {url}")
            except urllib.error.HTTPError as e:
                logger.warning(f"HTTPError sending webhook to {url} (attempt {attempt}): {e.code} - {e.reason}")
            except urllib.error.URLError as e:
                logger.warning(f"URLError sending webhook to {url} (attempt {attempt}): {e.reason}")
            except Exception as e:
                logger.warning(f"Unexpected error sending webhook to {url} (attempt {attempt}): {e}")
                
            if attempt < max_retries:
                logger.info(f"Retrying webhook delivery to {url} in {delay} seconds (attempt {attempt + 1}/{max_retries})...")
                time.sleep(delay)
                delay *= 2.0  # Exponential backoff
            else:
                logger.error(f"Failed to deliver webhook to {url} after {max_retries} retries.")
