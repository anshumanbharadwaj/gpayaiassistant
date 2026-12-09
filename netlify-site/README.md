# Munshi Voice Banking Demo — Netlify package

This is an installable research PWA. Payments, balances, and face scanning are simulations; it does not move real money. The demo flow runs in the browser and persists only in that browser's local storage.

## Upload to Netlify

1. Unzip `munshi-netlify.zip`.
2. While signed in to Netlify, drag the **`munshi-netlify` folder** (the folder containing this file, `netlify.toml`, `public`, and `netlify`) into [Netlify Drop](https://app.netlify.com/drop). Netlify's drop interface expects an unpacked folder, not the ZIP itself.
3. If Netlify asks for settings, set the publish directory to `public` and functions directory to `netlify/functions`. The included `netlify.toml` already declares both.
4. Add `ELEVENLABS_API_KEY` in **Project configuration → Environment variables**, with access to the Functions scope. Redeploy after adding it. Do not put the value into this ZIP or `netlify.toml`.

The TTS function selects these ElevenLabs voices: Assamese `eMOhw5COtMRaIiF0N8lV`, Hindi `4vHFqEThBSdolh6O2GCe`, English `bIHbv24MWmeRgasZH58o`. ElevenLabs Scribe handles microphone transcription if the function and key are available; browser recognition is the fallback.

The app's static payment demo works even if Netlify Functions are unavailable. In that case, speech depends on voices installed in the visitor's browser or device. The custom ElevenLabs voices require a valid secret API key and the deployed Netlify Functions; voice IDs alone are insufficient.

## Verify after deployment

- Open `/api/status`. `elevenLabsConfigured` should be `true` once the secret is set and the site is redeployed.
- Install the PWA from the browser's install option.
- Select Assamese or Hindi, start voice, and listen for a spoken prompt.
- Try the simulated payment flow and confirm the face scan ends with a tick and success screen.
