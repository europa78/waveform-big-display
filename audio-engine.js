/**
 * Audio Engine - Core Web Audio API implementation
 * Handles audio loading, playback, filtering, and ADSR envelope
 */
class AudioEngine {
    constructor() {
        this.audioContext = null;
        this.audioBuffer = null;
        this.sourceNode = null;
        this.gainNode = null;
        this.lowPassFilter = null;
        this.highPassFilter = null;
        this.analyserNode = null;

        this.isPlaying = false;
        this.isLooping = false;
        this.startTime = 0;
        this.pauseTime = 0;
        this.playbackStartTime = 0;

        // Selection markers (in seconds)
        this.selectionStart = 0;
        this.selectionEnd = 0;

        // ADSR parameters (in seconds)
        this.adsr = {
            attack: 0.01,
            decay: 0.1,
            sustain: 0.7,
            release: 0.2,
            enabled: false
        };

        // Filter settings
        this.filters = {
            lowPass: {
                enabled: false,
                frequency: 20000,
                Q: 1
            },
            highPass: {
                enabled: false,
                frequency: 20,
                Q: 1
            }
        };

        this.masterVolume = 0.8;

        // Callbacks
        this.onPlaybackEnd = null;
        this.onTimeUpdate = null;

        this._timeUpdateInterval = null;
        this._initContext();
    }

    _initContext() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
            console.error('Web Audio API not supported:', e);
        }
    }

    async resumeContext() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }

    async loadAudioFile(file) {
        await this.resumeContext();

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                try {
                    const arrayBuffer = e.target.result;
                    this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
                    this.selectionStart = 0;
                    this.selectionEnd = this.audioBuffer.duration;
                    this.pauseTime = 0;
                    resolve(this.audioBuffer);
                } catch (error) {
                    reject(new Error('Failed to decode audio file: ' + error.message));
                }
            };
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsArrayBuffer(file);
        });
    }

    async loadAudioUrl(url) {
        await this.resumeContext();

        const response = await fetch(url);
        const arrayBuffer = await response.arrayBuffer();
        this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
        this.selectionStart = 0;
        this.selectionEnd = this.audioBuffer.duration;
        this.pauseTime = 0;
        return this.audioBuffer;
    }

    _createAudioGraph() {
        if (!this.audioContext || !this.audioBuffer) return null;

        // Create source node
        this.sourceNode = this.audioContext.createBufferSource();
        this.sourceNode.buffer = this.audioBuffer;
        this.sourceNode.loop = false;

        // Create gain node for volume and ADSR
        this.gainNode = this.audioContext.createGain();
        this.gainNode.gain.value = this.masterVolume;

        // Create filters
        this.lowPassFilter = this.audioContext.createBiquadFilter();
        this.lowPassFilter.type = 'lowpass';
        this.lowPassFilter.frequency.value = this.filters.lowPass.frequency;
        this.lowPassFilter.Q.value = this.filters.lowPass.Q;

        this.highPassFilter = this.audioContext.createBiquadFilter();
        this.highPassFilter.type = 'highpass';
        this.highPassFilter.frequency.value = this.filters.highPass.frequency;
        this.highPassFilter.Q.value = this.filters.highPass.Q;

        // Create analyser for metering
        this.analyserNode = this.audioContext.createAnalyser();
        this.analyserNode.fftSize = 256;

        // Connect the audio graph
        let currentNode = this.sourceNode;

        if (this.filters.highPass.enabled) {
            currentNode.connect(this.highPassFilter);
            currentNode = this.highPassFilter;
        }

        if (this.filters.lowPass.enabled) {
            currentNode.connect(this.lowPassFilter);
            currentNode = this.lowPassFilter;
        }

        currentNode.connect(this.gainNode);
        this.gainNode.connect(this.analyserNode);
        this.analyserNode.connect(this.audioContext.destination);

        return this.sourceNode;
    }

    _applyADSR(startTime, duration) {
        if (!this.adsr.enabled || !this.gainNode) return;

        const now = startTime;
        const gain = this.gainNode.gain;
        const { attack, decay, sustain, release } = this.adsr;
        const sustainLevel = sustain * this.masterVolume;
        const endTime = now + duration;

        // Cancel any previous scheduled values
        gain.cancelScheduledValues(now);

        // Start at 0
        gain.setValueAtTime(0, now);

        // Attack phase
        gain.linearRampToValueAtTime(this.masterVolume, now + attack);

        // Decay phase
        gain.linearRampToValueAtTime(sustainLevel, now + attack + decay);

        // Sustain (hold at sustain level until release)
        const releaseStart = Math.max(now + attack + decay, endTime - release);
        gain.setValueAtTime(sustainLevel, releaseStart);

        // Release phase
        gain.linearRampToValueAtTime(0, endTime);
    }

    play(fromStart = false) {
        if (!this.audioBuffer) return;

        this.stop(true);

        this._createAudioGraph();

        const offset = fromStart ? this.selectionStart : Math.max(this.selectionStart, this.pauseTime);
        const duration = this.selectionEnd - offset;

        if (duration <= 0) return;

        this.playbackStartTime = this.audioContext.currentTime;
        this.startTime = offset;

        // Apply ADSR envelope
        if (this.adsr.enabled) {
            this._applyADSR(this.playbackStartTime, duration);
        }

        this.sourceNode.start(0, offset, duration);
        this.isPlaying = true;

        this.sourceNode.onended = () => {
            if (this.isPlaying) {
                if (this.isLooping) {
                    this.play(true);
                } else {
                    this.stop();
                    if (this.onPlaybackEnd) {
                        this.onPlaybackEnd();
                    }
                }
            }
        };

        this._startTimeUpdate();
    }

    stop(preservePosition = false) {
        if (this.sourceNode) {
            try {
                this.sourceNode.onended = null;
                this.sourceNode.stop();
            } catch (e) {
                // Ignore if already stopped
            }
            this.sourceNode = null;
        }

        if (!preservePosition) {
            this.pauseTime = this.selectionStart;
        } else if (this.isPlaying) {
            const elapsed = this.audioContext.currentTime - this.playbackStartTime;
            this.pauseTime = Math.min(this.startTime + elapsed, this.selectionEnd);
        }

        this.isPlaying = false;
        this._stopTimeUpdate();
    }

    pause() {
        if (this.isPlaying) {
            const elapsed = this.audioContext.currentTime - this.playbackStartTime;
            this.pauseTime = Math.min(this.startTime + elapsed, this.selectionEnd);
            this.stop(true);
        }
    }

    togglePlayPause() {
        if (this.isPlaying) {
            this.pause();
        } else {
            this.play();
        }
    }

    setLoop(enabled) {
        this.isLooping = enabled;
    }

    toggleLoop() {
        this.isLooping = !this.isLooping;
        return this.isLooping;
    }

    seekTo(time) {
        const wasPlaying = this.isPlaying;
        if (wasPlaying) {
            this.stop(true);
        }
        this.pauseTime = Math.max(this.selectionStart, Math.min(time, this.selectionEnd));
        if (wasPlaying) {
            this.play();
        }
    }

    setSelection(start, end) {
        this.selectionStart = Math.max(0, start);
        this.selectionEnd = Math.min(end, this.audioBuffer ? this.audioBuffer.duration : end);

        // Adjust pause time if outside selection
        if (this.pauseTime < this.selectionStart) {
            this.pauseTime = this.selectionStart;
        } else if (this.pauseTime > this.selectionEnd) {
            this.pauseTime = this.selectionEnd;
        }
    }

    resetSelection() {
        if (this.audioBuffer) {
            this.selectionStart = 0;
            this.selectionEnd = this.audioBuffer.duration;
            this.pauseTime = 0;
        }
    }

    // Volume control
    setVolume(value) {
        this.masterVolume = Math.max(0, Math.min(1, value));
        if (this.gainNode && !this.adsr.enabled) {
            this.gainNode.gain.value = this.masterVolume;
        }
    }

    // ADSR controls
    setADSR(attack, decay, sustain, release) {
        this.adsr.attack = attack;
        this.adsr.decay = decay;
        this.adsr.sustain = sustain;
        this.adsr.release = release;
    }

    setADSREnabled(enabled) {
        this.adsr.enabled = enabled;
    }

    // Filter controls
    setLowPassFilter(frequency, Q) {
        this.filters.lowPass.frequency = frequency;
        this.filters.lowPass.Q = Q;
        if (this.lowPassFilter) {
            this.lowPassFilter.frequency.value = frequency;
            this.lowPassFilter.Q.value = Q;
        }
    }

    setLowPassEnabled(enabled) {
        this.filters.lowPass.enabled = enabled;
        if (this.isPlaying) {
            // Rebuild audio graph
            const currentTime = this.getCurrentTime();
            this.stop(true);
            this.pauseTime = currentTime;
            this.play();
        }
    }

    setHighPassFilter(frequency, Q) {
        this.filters.highPass.frequency = frequency;
        this.filters.highPass.Q = Q;
        if (this.highPassFilter) {
            this.highPassFilter.frequency.value = frequency;
            this.highPassFilter.Q.value = Q;
        }
    }

    setHighPassEnabled(enabled) {
        this.filters.highPass.enabled = enabled;
        if (this.isPlaying) {
            // Rebuild audio graph
            const currentTime = this.getCurrentTime();
            this.stop(true);
            this.pauseTime = currentTime;
            this.play();
        }
    }

    // Get current playback time
    getCurrentTime() {
        if (!this.isPlaying) {
            return this.pauseTime;
        }
        const elapsed = this.audioContext.currentTime - this.playbackStartTime;
        return Math.min(this.startTime + elapsed, this.selectionEnd);
    }

    // Get duration
    getDuration() {
        return this.audioBuffer ? this.audioBuffer.duration : 0;
    }

    // Get selection duration
    getSelectionDuration() {
        return this.selectionEnd - this.selectionStart;
    }

    // Get audio buffer for waveform rendering
    getAudioBuffer() {
        return this.audioBuffer;
    }

    // Get sample rate
    getSampleRate() {
        return this.audioBuffer ? this.audioBuffer.sampleRate : 44100;
    }

    // Get channel data
    getChannelData(channel = 0) {
        if (!this.audioBuffer || channel >= this.audioBuffer.numberOfChannels) {
            return null;
        }
        return this.audioBuffer.getChannelData(channel);
    }

    // Get meter levels
    getMeterLevels() {
        if (!this.analyserNode || !this.isPlaying) {
            return { left: 0, right: 0 };
        }

        const dataArray = new Uint8Array(this.analyserNode.frequencyBinCount);
        this.analyserNode.getByteFrequencyData(dataArray);

        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
        }
        const average = sum / dataArray.length / 255;

        return { left: average, right: average };
    }

    // Time update callbacks
    _startTimeUpdate() {
        this._stopTimeUpdate();
        this._timeUpdateInterval = setInterval(() => {
            if (this.onTimeUpdate && this.isPlaying) {
                this.onTimeUpdate(this.getCurrentTime());
            }
        }, 16); // ~60fps
    }

    _stopTimeUpdate() {
        if (this._timeUpdateInterval) {
            clearInterval(this._timeUpdateInterval);
            this._timeUpdateInterval = null;
        }
    }

    // Clean up
    destroy() {
        this.stop();
        this._stopTimeUpdate();
        if (this.audioContext) {
            this.audioContext.close();
        }
    }
}

// Export for use in other modules
window.AudioEngine = AudioEngine;
