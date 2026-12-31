BuilderForce WhatsApp test build for Windows — Baileys 7.3.1 (test only)

1. Install Node.js 24 and extract the zip into a new folder. Open Command Prompt in that folder.
2. Run bf-test number +4915112345678 with the number you will send from, including its country code. Group messages are disabled.
3. Run bf-test channels login --channel whatsapp. The first run installs the CLI and needs internet access. On the phone you want to link, open WhatsApp, Settings, Linked devices, Link a device. Scan the QR code privately.
4. Run bf-test gateway and leave the window open. Send a short test message from the allowed phone. Verify receipt and report whether a reply arrives.
5. Press Ctrl+C and run bf-test gateway again. In a second Command Prompt in the same folder, run bf-test channels status and confirm the phone stays linked. Try a second message.
6. Stop the gateway, unlink the device on the phone and delete the test folder.

Keep the QR code, data folder, tokens and logs private. Report only the steps that worked or failed and any redacted error text.
