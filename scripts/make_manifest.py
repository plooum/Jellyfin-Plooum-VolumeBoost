"""Prints a Jellyfin plugin repository manifest (a JSON list of plugins) for one version."""

import datetime
import hashlib
import json
import sys

GUID = "ebd43331-6eaa-430f-86d0-f1ed3cb90ed9"  # Plugin.Id
TARGET_ABI = "12.4.0.0"  # oldest Jellyfin the plugin runs on


def main(version: str, zip_path: str, source_url: str, changelog: str) -> None:
    with open(zip_path, "rb") as f:
        checksum = hashlib.md5(f.read()).hexdigest()  # Jellyfin checks the zip's MD5
    manifest = [
        {
            "guid": GUID,
            "name": "Plooum Volume Boost",
            "overview": "Raise the volume above 100% in the web player",
            "description": "Lets the volume slider of Jellyfin's web video player go past 100%, up to 400%. "
            "The sound is boosted in the browser; native apps are not affected.",
            "owner": "plooum",
            "category": "General",
            "versions": [
                {
                    "version": version,
                    "changelog": changelog or f"Version {version}",
                    "targetAbi": TARGET_ABI,
                    "sourceUrl": source_url,
                    "checksum": checksum,
                    "timestamp": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                }
            ],
        }
    ]
    json.dump(manifest, sys.stdout, indent=2)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main(*sys.argv[1:5])
