import importlib.util
import io
import os
import unittest
import zipfile
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("store", Path(__file__).resolve().parents[1] / "scripts/store-msix.py")
store = importlib.util.module_from_spec(spec)
spec.loader.exec_module(store)


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.app = {"packageIdentityName": store.IDENTITY, "lastPublishedApplicationSubmission": {"id": "1"}}
        self.old = {"applicationPackages": [{"version": "1.3.5.0"}]}
        self.api = Mock(side_effect=[self.app, self.old])

    def test_check_is_read_only(self):
        store.run(self.api, "check")
        self.assertEqual(self.api.call_count, 2)
        self.assertTrue(all(len(call.args) <= 1 for call in self.api.call_args_list))

    def test_preserve_pending(self):
        self.app["pendingApplicationSubmission"] = {"id": "2"}
        with self.assertRaises(SystemExit):
            store.run(self.api, "submit")
        self.assertEqual(self.api.call_count, 2)

    def test_wrong_product(self):
        self.app["packageIdentityName"] = "Other"
        with self.assertRaises(SystemExit):
            store.run(self.api, "submit")
        self.assertEqual(self.api.call_count, 1)

    def test_reject_repeat(self):
        with patch.object(store, "bundle_for", return_value=(None, (1, 3, 5, 0))):
            with self.assertRaises(SystemExit):
                store.submit(self.api, "v0.3.5", self.old)
        self.api.assert_not_called()

    @patch.dict(os.environ, STORE_TAG="v0.3.6")
    @patch.object(store.time, "sleep")
    @patch.object(store, "request")
    def test_publish(self, upload, sleep):
        file = Path(__file__)
        draft = {"id": "2", "fileUploadUrl": "https://test.blob.core.windows.net/upload",
                 "applicationPackages": [{"fileStatus": "Uploaded"}], "listings": {"es": {}}}
        self.api.side_effect = [self.app, self.old, draft, {}, {}, {"status": "PreProcessing"}]
        with patch.object(store, "bundle_for", return_value=(file, (1, 3, 6, 0))):
            store.run(self.api, "submit")
        with zipfile.ZipFile(io.BytesIO(upload.call_args.args[-1])) as archive:
            self.assertEqual(archive.namelist(), [file.name])
        self.assertEqual([p["fileStatus"] for p in draft["applicationPackages"]], ["PendingDelete", "PendingUpload"])
        self.assertEqual(draft["listings"], {"es": {}})
        self.api.assert_any_call("/submissions/2/commit", "POST")


if __name__ == "__main__":
    unittest.main()
