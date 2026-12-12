# Trusted-device recovery secret

The first-device bootstrap generates a 32-byte random recovery secret and stores only its SHA-256 hash in the server-side registration/recovery record. The user must preserve the displayed Base64 value outside the device.

## Recovering device enrollment

1. Sign in to the same account with the email OTP.
2. On the replacement browser/device, create a pending registration using **Request add device with QR**. This creates local signing/agreement private keys and a challenge.
3. In the account modal, choose **Recover device trust with recovery key**.
4. Enter the challenge ID and the 32-byte Base64 recovery secret.
5. The function verifies the hash and approves the registration challenge; the pending device signs completion locally.

The secret is sent over HTTPS to the Supabase Edge Function for hash verification; it is not stored as plaintext by the function. Treat it as sensitive and never paste it into third-party sites or support chats.

## Important E2EE limitation

This recovery secret approves enrollment of a replacement trusted device. **It does not recover the account DEK.** If the only DEK copies/self-envelopes were on devices that are permanently lost and no DEK envelope/backup is available, server-side ciphertext remains unrecoverable. Email OTP restores account identity/session, not cryptographic data keys.

This workflow still requires a real end-to-end test with a test account and a preserved recovery secret.
