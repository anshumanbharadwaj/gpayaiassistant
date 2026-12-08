"""Prepare mono browser PCM consistently for all local recognizers."""
import io
import wave

import numpy as np

SAMPLE_RATE = 16000


def prepare_audio(audio):
    with wave.open(io.BytesIO(audio), 'rb') as reader:
        if reader.getnchannels() != 1 or reader.getsampwidth() != 2:
            raise ValueError('Expected mono 16-bit WAV')
        rate = reader.getframerate()
        data = reader.readframes(reader.getnframes())
    samples = np.frombuffer(data, dtype='<i2').astype(np.float32) / 32768
    if rate < 8000 or rate > 192000 or len(samples) < rate * 0.08:
        raise ValueError('Recording is too short or has an unsupported sample rate')

    samples -= samples.mean()
    if rate > SAMPLE_RATE:
        # Suppress frequencies above the output Nyquist limit before decimation.
        band = min(0.5, 7200 / rate)
        taps = np.arange(-48, 49)
        kernel = 2 * band * np.sinc(2 * band * taps) * np.hanning(taps.size)
        samples = np.convolve(samples, kernel / kernel.sum(), mode='same')
    if rate != SAMPLE_RATE:
        grid = np.arange(round(len(samples) * SAMPLE_RATE / rate)) * rate / SAMPLE_RATE
        samples = np.interp(grid, np.arange(len(samples)), samples)

    # Lift quiet speech without fully amplifying a near-silent recording.
    peak = np.quantile(np.abs(samples), 0.99)
    if 0.002 <= peak < 0.14:
        samples *= min(8.0, 0.14 / peak)
    return np.ascontiguousarray(samples.clip(-1, 1), dtype=np.float32)
