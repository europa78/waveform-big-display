/**
 * Hit Point Detection - Transient detection algorithm
 * Implements onset detection for finding hit points in audio samples
 */
class HitPointDetector {
    constructor() {
        // Detection parameters
        this.sensitivity = 0.5;  // 0-1, higher = more sensitive
        this.threshold = 0.3;    // 0-1, minimum amplitude threshold

        // Internal parameters
        this.windowSize = 1024;
        this.hopSize = 512;
        this.minTimeBetweenOnsets = 0.05; // 50ms minimum between hit points
    }

    /**
     * Set detection sensitivity (0-1)
     */
    setSensitivity(value) {
        this.sensitivity = Math.max(0, Math.min(1, value));
    }

    /**
     * Set amplitude threshold (0-1)
     */
    setThreshold(value) {
        this.threshold = Math.max(0, Math.min(1, value));
    }

    /**
     * Detect hit points in an audio buffer
     * Returns array of time positions in seconds
     */
    detect(audioBuffer, startTime = 0, endTime = null) {
        if (!audioBuffer) return [];

        const sampleRate = audioBuffer.sampleRate;
        const channelData = audioBuffer.getChannelData(0);

        if (endTime === null) {
            endTime = audioBuffer.duration;
        }

        const startSample = Math.floor(startTime * sampleRate);
        const endSample = Math.floor(endTime * sampleRate);

        // Calculate spectral flux for onset detection
        const onsetFunction = this._calculateSpectralFlux(channelData, startSample, endSample);

        // Find peaks in onset function
        const hitPoints = this._findPeaks(onsetFunction, sampleRate, startTime);

        return hitPoints;
    }

    /**
     * Calculate spectral flux - measures how quickly the power spectrum changes
     */
    _calculateSpectralFlux(samples, startSample, endSample) {
        const windowSize = this.windowSize;
        const hopSize = this.hopSize;
        const numFrames = Math.floor((endSample - startSample - windowSize) / hopSize);

        if (numFrames <= 0) return [];

        const flux = new Float32Array(numFrames);
        let prevSpectrum = null;

        // Hann window
        const window = this._hannWindow(windowSize);

        for (let frame = 0; frame < numFrames; frame++) {
            const frameStart = startSample + frame * hopSize;

            // Apply window and compute magnitude spectrum
            const spectrum = this._computeMagnitudeSpectrum(samples, frameStart, windowSize, window);

            if (prevSpectrum) {
                // Calculate spectral flux (sum of positive differences)
                let fluxSum = 0;
                for (let bin = 0; bin < spectrum.length; bin++) {
                    const diff = spectrum[bin] - prevSpectrum[bin];
                    if (diff > 0) {
                        fluxSum += diff;
                    }
                }
                flux[frame] = fluxSum;
            }

            prevSpectrum = spectrum;
        }

        // Normalize flux
        const maxFlux = Math.max(...flux);
        if (maxFlux > 0) {
            for (let i = 0; i < flux.length; i++) {
                flux[i] /= maxFlux;
            }
        }

        return flux;
    }

    /**
     * Generate Hann window
     */
    _hannWindow(size) {
        const window = new Float32Array(size);
        for (let i = 0; i < size; i++) {
            window[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (size - 1)));
        }
        return window;
    }

    /**
     * Compute magnitude spectrum using simple DFT
     * (Using a simplified approach for performance - in production, use FFT)
     */
    _computeMagnitudeSpectrum(samples, offset, windowSize, window) {
        const numBins = windowSize / 2;
        const spectrum = new Float32Array(numBins);

        // Apply window and compute energy in frequency bands
        // Simplified approach: divide into bands and compute RMS
        const bandSize = Math.floor(windowSize / numBins);

        for (let band = 0; band < numBins; band++) {
            let energy = 0;
            const start = band * bandSize;
            const end = Math.min(start + bandSize, windowSize);

            for (let i = start; i < end; i++) {
                const sampleIdx = offset + i;
                if (sampleIdx < samples.length) {
                    const sample = samples[sampleIdx] * window[i];
                    energy += sample * sample;
                }
            }

            spectrum[band] = Math.sqrt(energy / (end - start));
        }

        return spectrum;
    }

    /**
     * Find peaks in the onset function
     */
    _findPeaks(flux, sampleRate, startTime) {
        const hitPoints = [];

        if (flux.length === 0) return hitPoints;

        // Adaptive threshold based on sensitivity
        const baseSensitivity = 1 - this.sensitivity;
        const adaptiveWindowSize = Math.floor(flux.length * 0.1); // 10% of total length

        // Calculate local statistics for adaptive thresholding
        const localMean = new Float32Array(flux.length);
        const localStd = new Float32Array(flux.length);

        for (let i = 0; i < flux.length; i++) {
            const windowStart = Math.max(0, i - adaptiveWindowSize);
            const windowEnd = Math.min(flux.length, i + adaptiveWindowSize);
            const windowLength = windowEnd - windowStart;

            // Calculate mean
            let sum = 0;
            for (let j = windowStart; j < windowEnd; j++) {
                sum += flux[j];
            }
            localMean[i] = sum / windowLength;

            // Calculate standard deviation
            let variance = 0;
            for (let j = windowStart; j < windowEnd; j++) {
                const diff = flux[j] - localMean[i];
                variance += diff * diff;
            }
            localStd[i] = Math.sqrt(variance / windowLength);
        }

        // Find peaks above adaptive threshold
        const minSamplesBetween = Math.floor(this.minTimeBetweenOnsets * sampleRate / this.hopSize);
        let lastPeakIdx = -minSamplesBetween;

        for (let i = 1; i < flux.length - 1; i++) {
            // Skip if too close to last peak
            if (i - lastPeakIdx < minSamplesBetween) continue;

            // Check if this is a local maximum
            if (flux[i] > flux[i - 1] && flux[i] > flux[i + 1]) {
                // Calculate adaptive threshold
                const adaptiveThreshold = localMean[i] + baseSensitivity * 2 * localStd[i];
                const absoluteThreshold = this.threshold;

                // Check if peak exceeds both thresholds
                if (flux[i] > adaptiveThreshold && flux[i] > absoluteThreshold) {
                    const time = startTime + (i * this.hopSize) / sampleRate;
                    hitPoints.push(time);
                    lastPeakIdx = i;
                }
            }
        }

        // Also check for strong amplitude transients (simple peak detection as backup)
        this._addAmplitudeTransients(hitPoints, sampleRate, startTime);

        // Sort and remove duplicates
        hitPoints.sort((a, b) => a - b);

        return this._removeDuplicates(hitPoints);
    }

    /**
     * Add simple amplitude-based transients
     */
    _addAmplitudeTransients(hitPoints, sampleRate, startTime) {
        // This is a simplified backup method
        // Real implementation would analyze the original samples
    }

    /**
     * Remove duplicate hit points that are too close together
     */
    _removeDuplicates(hitPoints) {
        if (hitPoints.length <= 1) return hitPoints;

        const result = [hitPoints[0]];

        for (let i = 1; i < hitPoints.length; i++) {
            if (hitPoints[i] - result[result.length - 1] >= this.minTimeBetweenOnsets) {
                result.push(hitPoints[i]);
            }
        }

        return result;
    }

    /**
     * Alternative detection method using energy envelope
     * Good for simpler transient detection
     */
    detectByEnergy(audioBuffer, startTime = 0, endTime = null) {
        if (!audioBuffer) return [];

        const sampleRate = audioBuffer.sampleRate;
        const channelData = audioBuffer.getChannelData(0);

        if (endTime === null) {
            endTime = audioBuffer.duration;
        }

        const startSample = Math.floor(startTime * sampleRate);
        const endSample = Math.floor(endTime * sampleRate);

        const hitPoints = [];
        const windowSize = Math.floor(sampleRate * 0.01); // 10ms window
        const hopSize = Math.floor(windowSize / 2);

        let prevEnergy = 0;
        let lastHitTime = -this.minTimeBetweenOnsets;

        for (let i = startSample; i < endSample - windowSize; i += hopSize) {
            // Calculate window energy
            let energy = 0;
            for (let j = 0; j < windowSize; j++) {
                const sample = channelData[i + j];
                energy += sample * sample;
            }
            energy = Math.sqrt(energy / windowSize);

            // Detect sudden energy increase
            const energyRatio = prevEnergy > 0.001 ? energy / prevEnergy : 0;
            const time = i / sampleRate;

            // Sensitivity affects how much increase triggers a hit
            const requiredRatio = 1.5 + (1 - this.sensitivity) * 3; // Range: 1.5 to 4.5

            if (energyRatio > requiredRatio &&
                energy > this.threshold * 0.3 &&
                time - lastHitTime >= this.minTimeBetweenOnsets) {
                hitPoints.push(time);
                lastHitTime = time;
            }

            prevEnergy = energy;
        }

        return hitPoints;
    }

    /**
     * Combined detection using both methods for better accuracy
     */
    detectCombined(audioBuffer, startTime = 0, endTime = null) {
        const spectralHits = this.detect(audioBuffer, startTime, endTime);
        const energyHits = this.detectByEnergy(audioBuffer, startTime, endTime);

        // Merge both results
        const combined = [...spectralHits, ...energyHits];
        combined.sort((a, b) => a - b);

        return this._removeDuplicates(combined);
    }
}

// Export for use in other modules
window.HitPointDetector = HitPointDetector;
