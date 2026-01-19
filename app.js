/**
 * Waveform Audio Editor - Main Application
 * Integrates audio engine, waveform renderer, and hit detection
 */
class WaveformApp {
    constructor() {
        // Core components
        this.audioEngine = new AudioEngine();
        this.waveformRenderer = null;
        this.hitDetector = new HitPointDetector();

        // DOM Elements
        this.elements = {};

        // State
        this.isLoaded = false;
        this.isDraggingMarker = null;
        this.fileName = '';

        // Bind methods
        this._onTimeUpdate = this._onTimeUpdate.bind(this);
        this._onPlaybackEnd = this._onPlaybackEnd.bind(this);

        // Initialize
        this._init();
    }

    _init() {
        this._cacheElements();
        this._initWaveformRenderer();
        this._bindEvents();
        this._updateUI();
        this._drawADSRCanvas();
    }

    _cacheElements() {
        this.elements = {
            // File controls
            loadFileBtn: document.getElementById('loadFileBtn'),
            fileInput: document.getElementById('fileInput'),
            fileName: document.getElementById('fileName'),

            // Waveform
            waveformContainer: document.getElementById('waveformContainer'),
            waveformCanvas: document.getElementById('waveformCanvas'),
            overlayCanvas: document.getElementById('overlayCanvas'),
            rulerCanvas: document.getElementById('rulerCanvas'),
            dropZone: document.getElementById('dropZone'),

            // Markers
            startMarker: document.getElementById('startMarker'),
            endMarker: document.getElementById('endMarker'),
            playhead: document.getElementById('playhead'),

            // Time display
            currentTime: document.getElementById('currentTime'),
            totalTime: document.getElementById('totalTime'),

            // Zoom
            zoomIn: document.getElementById('zoomIn'),
            zoomOut: document.getElementById('zoomOut'),
            zoomFit: document.getElementById('zoomFit'),
            zoomLevel: document.getElementById('zoomLevel'),

            // Transport
            playBtn: document.getElementById('playBtn'),
            stopBtn: document.getElementById('stopBtn'),
            loopBtn: document.getElementById('loopBtn'),
            snapToMarkers: document.getElementById('snapToMarkers'),

            // Marker inputs
            startTime: document.getElementById('startTime'),
            endTime: document.getElementById('endTime'),
            setStartBtn: document.getElementById('setStartBtn'),
            setEndBtn: document.getElementById('setEndBtn'),
            resetMarkersBtn: document.getElementById('resetMarkersBtn'),

            // Hit points
            sensitivity: document.getElementById('sensitivity'),
            sensitivityValue: document.getElementById('sensitivityValue'),
            threshold: document.getElementById('threshold'),
            thresholdValue: document.getElementById('thresholdValue'),
            detectHitpointsBtn: document.getElementById('detectHitpointsBtn'),
            clearHitpointsBtn: document.getElementById('clearHitpointsBtn'),
            hitpointCount: document.getElementById('hitpointCount'),

            // ADSR
            attack: document.getElementById('attack'),
            attackValue: document.getElementById('attackValue'),
            decay: document.getElementById('decay'),
            decayValue: document.getElementById('decayValue'),
            sustain: document.getElementById('sustain'),
            sustainValue: document.getElementById('sustainValue'),
            release: document.getElementById('release'),
            releaseValue: document.getElementById('releaseValue'),
            adsrEnabled: document.getElementById('adsrEnabled'),
            adsrCanvas: document.getElementById('adsrCanvas'),

            // Filters
            lpfEnabled: document.getElementById('lpfEnabled'),
            lpfFreq: document.getElementById('lpfFreq'),
            lpfFreqValue: document.getElementById('lpfFreqValue'),
            lpfQ: document.getElementById('lpfQ'),
            lpfQValue: document.getElementById('lpfQValue'),
            hpfEnabled: document.getElementById('hpfEnabled'),
            hpfFreq: document.getElementById('hpfFreq'),
            hpfFreqValue: document.getElementById('hpfFreqValue'),
            hpfQ: document.getElementById('hpfQ'),
            hpfQValue: document.getElementById('hpfQValue'),

            // Output
            masterVolume: document.getElementById('masterVolume'),
            volumeValue: document.getElementById('volumeValue'),
            meterLeft: document.getElementById('meterLeft'),
            meterRight: document.getElementById('meterRight'),

            // Status
            status: document.getElementById('status'),
            sampleInfo: document.getElementById('sampleInfo')
        };
    }

    _initWaveformRenderer() {
        this.waveformRenderer = new WaveformRenderer(
            this.elements.waveformCanvas,
            this.elements.overlayCanvas,
            this.elements.rulerCanvas
        );
    }

    _bindEvents() {
        // Audio engine callbacks
        this.audioEngine.onTimeUpdate = this._onTimeUpdate;
        this.audioEngine.onPlaybackEnd = this._onPlaybackEnd;

        // File loading
        this.elements.loadFileBtn.addEventListener('click', () => {
            this.elements.fileInput.click();
        });

        this.elements.fileInput.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                this._loadFile(e.target.files[0]);
            }
        });

        // Drag and drop
        this._bindDragDrop();

        // Transport controls
        this.elements.playBtn.addEventListener('click', () => this._togglePlay());
        this.elements.stopBtn.addEventListener('click', () => this._stop());
        this.elements.loopBtn.addEventListener('click', () => this._toggleLoop());

        // Zoom controls
        this.elements.zoomIn.addEventListener('click', () => {
            this.waveformRenderer.zoomIn();
            this._updateZoomDisplay();
            this._updateMarkerPositions();
        });

        this.elements.zoomOut.addEventListener('click', () => {
            this.waveformRenderer.zoomOut();
            this._updateZoomDisplay();
            this._updateMarkerPositions();
        });

        this.elements.zoomFit.addEventListener('click', () => {
            this.waveformRenderer.zoomToFit();
            this._updateZoomDisplay();
            this._updateMarkerPositions();
        });

        // Marker buttons
        this.elements.setStartBtn.addEventListener('click', () => this._setStartMarker());
        this.elements.setEndBtn.addEventListener('click', () => this._setEndMarker());
        this.elements.resetMarkersBtn.addEventListener('click', () => this._resetMarkers());

        // Marker inputs
        this.elements.startTime.addEventListener('change', () => this._onStartTimeInput());
        this.elements.endTime.addEventListener('change', () => this._onEndTimeInput());

        // Marker dragging
        this._bindMarkerDrag();

        // Waveform click to seek
        this.elements.waveformContainer.addEventListener('click', (e) => {
            if (!this.isLoaded || this.isDraggingMarker) return;
            const time = this.waveformRenderer.getTimeFromEvent(e);
            this.audioEngine.seekTo(time);
            this._updatePlayhead();
        });

        // Hit points
        this.elements.sensitivity.addEventListener('input', () => this._onSensitivityChange());
        this.elements.threshold.addEventListener('input', () => this._onThresholdChange());
        this.elements.detectHitpointsBtn.addEventListener('click', () => this._detectHitPoints());
        this.elements.clearHitpointsBtn.addEventListener('click', () => this._clearHitPoints());

        // ADSR
        this.elements.attack.addEventListener('input', () => this._onADSRChange());
        this.elements.decay.addEventListener('input', () => this._onADSRChange());
        this.elements.sustain.addEventListener('input', () => this._onADSRChange());
        this.elements.release.addEventListener('input', () => this._onADSRChange());
        this.elements.adsrEnabled.addEventListener('change', () => this._onADSREnabledChange());

        // Filters
        this.elements.lpfEnabled.addEventListener('change', () => this._onFilterEnabledChange('lpf'));
        this.elements.lpfFreq.addEventListener('input', () => this._onFilterChange('lpf'));
        this.elements.lpfQ.addEventListener('input', () => this._onFilterChange('lpf'));

        this.elements.hpfEnabled.addEventListener('change', () => this._onFilterEnabledChange('hpf'));
        this.elements.hpfFreq.addEventListener('input', () => this._onFilterChange('hpf'));
        this.elements.hpfQ.addEventListener('input', () => this._onFilterChange('hpf'));

        // Volume
        this.elements.masterVolume.addEventListener('input', () => this._onVolumeChange());

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this._onKeyDown(e));

        // Meter update animation
        this._startMeterAnimation();
    }

    _bindDragDrop() {
        const dropZone = this.elements.dropZone;
        const container = this.elements.waveformContainer;

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            container.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
        });

        container.addEventListener('dragenter', () => {
            dropZone.classList.add('active');
        });

        container.addEventListener('dragleave', (e) => {
            if (!container.contains(e.relatedTarget)) {
                dropZone.classList.remove('active');
            }
        });

        container.addEventListener('drop', (e) => {
            dropZone.classList.remove('active');
            const files = e.dataTransfer.files;
            if (files.length > 0 && files[0].type.startsWith('audio/')) {
                this._loadFile(files[0]);
            }
        });
    }

    _bindMarkerDrag() {
        const startMarker = this.elements.startMarker;
        const endMarker = this.elements.endMarker;
        const container = this.elements.waveformContainer;

        const onMouseDown = (marker, type) => (e) => {
            if (!this.isLoaded) return;
            e.preventDefault();
            e.stopPropagation();
            this.isDraggingMarker = type;
            document.body.style.cursor = 'ew-resize';
        };

        const onMouseMove = (e) => {
            if (!this.isDraggingMarker) return;

            const rect = container.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const time = this.waveformRenderer.xToTime(x);
            const duration = this.audioEngine.getDuration();

            if (this.isDraggingMarker === 'start') {
                const newStart = Math.max(0, Math.min(time, this.audioEngine.selectionEnd - 0.01));
                this.audioEngine.setSelection(newStart, this.audioEngine.selectionEnd);
            } else if (this.isDraggingMarker === 'end') {
                const newEnd = Math.max(this.audioEngine.selectionStart + 0.01, Math.min(time, duration));
                this.audioEngine.setSelection(this.audioEngine.selectionStart, newEnd);
            }

            this._updateMarkerPositions();
            this._updateMarkerInputs();
            this.waveformRenderer.setSelection(
                this.audioEngine.selectionStart,
                this.audioEngine.selectionEnd
            );
        };

        const onMouseUp = () => {
            if (this.isDraggingMarker) {
                this.isDraggingMarker = null;
                document.body.style.cursor = '';
            }
        };

        startMarker.addEventListener('mousedown', onMouseDown(startMarker, 'start'));
        endMarker.addEventListener('mousedown', onMouseDown(endMarker, 'end'));

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    }

    async _loadFile(file) {
        try {
            this._setStatus('Loading...');
            this.elements.dropZone.classList.add('hidden');

            await this.audioEngine.loadAudioFile(file);

            this.isLoaded = true;
            this.fileName = file.name;
            this.elements.fileName.textContent = file.name;

            // Update waveform
            this.waveformRenderer.setAudioBuffer(this.audioEngine.getAudioBuffer());

            // Update UI
            this._updateTimeDisplay();
            this._updateMarkerPositions();
            this._updateMarkerInputs();
            this._updateSampleInfo();
            this._setStatus('Ready');

        } catch (error) {
            console.error('Error loading file:', error);
            this._setStatus('Error: ' + error.message);
            this.elements.dropZone.classList.remove('hidden');
        }
    }

    _togglePlay() {
        if (!this.isLoaded) return;

        if (this.audioEngine.isPlaying) {
            this.audioEngine.pause();
            this._updatePlayButton(false);
        } else {
            this.audioEngine.play();
            this._updatePlayButton(true);
            this.elements.playhead.style.display = 'block';
        }
    }

    _stop() {
        this.audioEngine.stop();
        this._updatePlayButton(false);
        this._updatePlayhead();
    }

    _toggleLoop() {
        const isLooping = this.audioEngine.toggleLoop();
        this.elements.loopBtn.classList.toggle('active', isLooping);
    }

    _updatePlayButton(playing) {
        const btn = this.elements.playBtn;
        btn.classList.toggle('playing', playing);
        btn.innerHTML = playing
            ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
            : '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
    }

    _onTimeUpdate(time) {
        this._updateCurrentTime(time);
        this._updatePlayhead();
    }

    _onPlaybackEnd() {
        this._updatePlayButton(false);
    }

    _updateTimeDisplay() {
        const duration = this.audioEngine.getDuration();
        this.elements.totalTime.textContent = this._formatTime(duration);
        this._updateCurrentTime(this.audioEngine.getCurrentTime());
    }

    _updateCurrentTime(time) {
        this.elements.currentTime.textContent = this._formatTime(time);
    }

    _updatePlayhead() {
        const time = this.audioEngine.getCurrentTime();
        const x = this.waveformRenderer.timeToX(time);
        this.elements.playhead.style.left = `${x}px`;
        this.elements.playhead.style.display = this.isLoaded ? 'block' : 'none';
    }

    _updateMarkerPositions() {
        if (!this.isLoaded) return;

        const startX = this.waveformRenderer.timeToX(this.audioEngine.selectionStart);
        const endX = this.waveformRenderer.timeToX(this.audioEngine.selectionEnd);

        this.elements.startMarker.style.left = `${startX}px`;
        this.elements.endMarker.style.left = `${endX}px`;

        this.elements.startMarker.style.display = 'block';
        this.elements.endMarker.style.display = 'block';
    }

    _updateMarkerInputs() {
        this.elements.startTime.value = this._formatTime(this.audioEngine.selectionStart);
        this.elements.endTime.value = this._formatTime(this.audioEngine.selectionEnd);
    }

    _updateZoomDisplay() {
        this.elements.zoomLevel.textContent = `${this.waveformRenderer.getZoomPercent()}%`;
    }

    _setStartMarker() {
        if (!this.isLoaded) return;
        const time = this.audioEngine.getCurrentTime();
        this.audioEngine.setSelection(time, this.audioEngine.selectionEnd);
        this._updateMarkerPositions();
        this._updateMarkerInputs();
        this.waveformRenderer.setSelection(time, this.audioEngine.selectionEnd);
    }

    _setEndMarker() {
        if (!this.isLoaded) return;
        const time = this.audioEngine.getCurrentTime();
        this.audioEngine.setSelection(this.audioEngine.selectionStart, time);
        this._updateMarkerPositions();
        this._updateMarkerInputs();
        this.waveformRenderer.setSelection(this.audioEngine.selectionStart, time);
    }

    _resetMarkers() {
        if (!this.isLoaded) return;
        this.audioEngine.resetSelection();
        this._updateMarkerPositions();
        this._updateMarkerInputs();
        this.waveformRenderer.setSelection(0, this.audioEngine.getDuration());
    }

    _onStartTimeInput() {
        const time = this._parseTime(this.elements.startTime.value);
        if (time !== null && time < this.audioEngine.selectionEnd) {
            this.audioEngine.setSelection(time, this.audioEngine.selectionEnd);
            this._updateMarkerPositions();
            this.waveformRenderer.setSelection(time, this.audioEngine.selectionEnd);
        }
    }

    _onEndTimeInput() {
        const time = this._parseTime(this.elements.endTime.value);
        if (time !== null && time > this.audioEngine.selectionStart) {
            this.audioEngine.setSelection(this.audioEngine.selectionStart, time);
            this._updateMarkerPositions();
            this.waveformRenderer.setSelection(this.audioEngine.selectionStart, time);
        }
    }

    // Hit point detection
    _onSensitivityChange() {
        const value = parseInt(this.elements.sensitivity.value);
        this.elements.sensitivityValue.textContent = `${value}%`;
        this.hitDetector.setSensitivity(value / 100);
    }

    _onThresholdChange() {
        const value = parseInt(this.elements.threshold.value);
        this.elements.thresholdValue.textContent = `${value}%`;
        this.hitDetector.setThreshold(value / 100);
    }

    _detectHitPoints() {
        if (!this.isLoaded) return;

        this._setStatus('Detecting hit points...');

        // Use setTimeout to allow UI update
        setTimeout(() => {
            const hitPoints = this.hitDetector.detectCombined(
                this.audioEngine.getAudioBuffer(),
                this.audioEngine.selectionStart,
                this.audioEngine.selectionEnd
            );

            this.waveformRenderer.setHitPoints(hitPoints);
            this.elements.hitpointCount.textContent = `${hitPoints.length} hit points detected`;
            this._setStatus('Ready');
        }, 10);
    }

    _clearHitPoints() {
        this.waveformRenderer.setHitPoints([]);
        this.elements.hitpointCount.textContent = '0 hit points detected';
    }

    // ADSR
    _onADSRChange() {
        const attack = parseInt(this.elements.attack.value) / 1000;
        const decay = parseInt(this.elements.decay.value) / 1000;
        const sustain = parseInt(this.elements.sustain.value) / 100;
        const release = parseInt(this.elements.release.value) / 1000;

        this.elements.attackValue.textContent = `${this.elements.attack.value}ms`;
        this.elements.decayValue.textContent = `${this.elements.decay.value}ms`;
        this.elements.sustainValue.textContent = `${this.elements.sustain.value}%`;
        this.elements.releaseValue.textContent = `${this.elements.release.value}ms`;

        this.audioEngine.setADSR(attack, decay, sustain, release);
        this._drawADSRCanvas();
    }

    _onADSREnabledChange() {
        const enabled = this.elements.adsrEnabled.checked;
        this.audioEngine.setADSREnabled(enabled);
    }

    _drawADSRCanvas() {
        const canvas = this.elements.adsrCanvas;
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;

        // Get values
        const attack = parseInt(this.elements.attack.value);
        const decay = parseInt(this.elements.decay.value);
        const sustain = parseInt(this.elements.sustain.value) / 100;
        const release = parseInt(this.elements.release.value);

        // Normalize for display
        const total = attack + decay + 500 + release; // 500ms sustain display
        const scale = (width - 20) / total;

        const aX = 10 + attack * scale;
        const dX = aX + decay * scale;
        const sX = dX + 500 * scale;
        const rX = sX + release * scale;

        // Clear
        ctx.fillStyle = '#252547';
        ctx.fillRect(0, 0, width, height);

        // Draw grid
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = 10 + (height - 20) * (i / 4);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        // Draw envelope
        ctx.strokeStyle = '#4a9eff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(10, height - 10);
        ctx.lineTo(aX, 10); // Attack
        ctx.lineTo(dX, 10 + (height - 20) * (1 - sustain)); // Decay
        ctx.lineTo(sX, 10 + (height - 20) * (1 - sustain)); // Sustain
        ctx.lineTo(rX, height - 10); // Release
        ctx.stroke();

        // Fill under curve
        ctx.fillStyle = 'rgba(74, 158, 255, 0.2)';
        ctx.beginPath();
        ctx.moveTo(10, height - 10);
        ctx.lineTo(aX, 10);
        ctx.lineTo(dX, 10 + (height - 20) * (1 - sustain));
        ctx.lineTo(sX, 10 + (height - 20) * (1 - sustain));
        ctx.lineTo(rX, height - 10);
        ctx.closePath();
        ctx.fill();

        // Draw points
        ctx.fillStyle = '#4a9eff';
        const points = [
            [10, height - 10],
            [aX, 10],
            [dX, 10 + (height - 20) * (1 - sustain)],
            [sX, 10 + (height - 20) * (1 - sustain)],
            [rX, height - 10]
        ];

        points.forEach(([x, y]) => {
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fill();
        });

        // Labels
        ctx.fillStyle = '#a0a0b8';
        ctx.font = '9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('A', (10 + aX) / 2, height - 2);
        ctx.fillText('D', (aX + dX) / 2, height - 2);
        ctx.fillText('S', (dX + sX) / 2, height - 2);
        ctx.fillText('R', (sX + rX) / 2, height - 2);
    }

    // Filters
    _onFilterEnabledChange(type) {
        if (type === 'lpf') {
            this.audioEngine.setLowPassEnabled(this.elements.lpfEnabled.checked);
        } else {
            this.audioEngine.setHighPassEnabled(this.elements.hpfEnabled.checked);
        }
    }

    _onFilterChange(type) {
        if (type === 'lpf') {
            const freq = parseInt(this.elements.lpfFreq.value);
            const q = parseFloat(this.elements.lpfQ.value);
            this.elements.lpfFreqValue.textContent = this._formatFrequency(freq);
            this.elements.lpfQValue.textContent = q.toFixed(1);
            this.audioEngine.setLowPassFilter(freq, q);
        } else {
            const freq = parseInt(this.elements.hpfFreq.value);
            const q = parseFloat(this.elements.hpfQ.value);
            this.elements.hpfFreqValue.textContent = this._formatFrequency(freq);
            this.elements.hpfQValue.textContent = q.toFixed(1);
            this.audioEngine.setHighPassFilter(freq, q);
        }
    }

    // Volume
    _onVolumeChange() {
        const value = parseInt(this.elements.masterVolume.value);
        this.elements.volumeValue.textContent = `${value}%`;
        this.audioEngine.setVolume(value / 100);
    }

    // Meters
    _startMeterAnimation() {
        const updateMeters = () => {
            if (this.audioEngine.isPlaying) {
                const levels = this.audioEngine.getMeterLevels();
                const leftFill = this.elements.meterLeft.querySelector('.meter-fill');
                const rightFill = this.elements.meterRight.querySelector('.meter-fill');
                leftFill.style.width = `${levels.left * 100}%`;
                rightFill.style.width = `${levels.right * 100}%`;
            } else {
                const leftFill = this.elements.meterLeft.querySelector('.meter-fill');
                const rightFill = this.elements.meterRight.querySelector('.meter-fill');
                leftFill.style.width = '0%';
                rightFill.style.width = '0%';
            }
            requestAnimationFrame(updateMeters);
        };
        requestAnimationFrame(updateMeters);
    }

    // Keyboard shortcuts
    _onKeyDown(e) {
        // Ignore if typing in input
        if (e.target.tagName === 'INPUT') return;

        switch (e.key.toLowerCase()) {
            case ' ':
                e.preventDefault();
                this._togglePlay();
                break;
            case 'l':
                this._toggleLoop();
                break;
            case 's':
                this._setStartMarker();
                break;
            case 'e':
                this._setEndMarker();
                break;
            case 'r':
                this._resetMarkers();
                break;
            case 'escape':
                this._stop();
                break;
        }
    }

    // Utility functions
    _formatTime(seconds) {
        if (!seconds || !isFinite(seconds)) return '0:00.000';
        const mins = Math.floor(seconds / 60);
        const secs = (seconds % 60).toFixed(3);
        return `${mins}:${secs.padStart(6, '0')}`;
    }

    _parseTime(timeStr) {
        const match = timeStr.match(/^(\d+):(\d+\.?\d*)$/);
        if (match) {
            return parseInt(match[1]) * 60 + parseFloat(match[2]);
        }
        const secs = parseFloat(timeStr);
        return isFinite(secs) ? secs : null;
    }

    _formatFrequency(hz) {
        if (hz >= 1000) {
            return `${(hz / 1000).toFixed(1)}kHz`;
        }
        return `${hz}Hz`;
    }

    _setStatus(message) {
        this.elements.status.textContent = message;
    }

    _updateSampleInfo() {
        if (!this.isLoaded) {
            this.elements.sampleInfo.textContent = '';
            return;
        }

        const buffer = this.audioEngine.getAudioBuffer();
        const sampleRate = buffer.sampleRate;
        const channels = buffer.numberOfChannels;
        const duration = buffer.duration.toFixed(2);

        this.elements.sampleInfo.textContent =
            `${sampleRate}Hz | ${channels}ch | ${duration}s`;
    }

    _updateUI() {
        // Initialize control displays
        this._onSensitivityChange();
        this._onThresholdChange();
        this._onADSRChange();
        this._onFilterChange('lpf');
        this._onFilterChange('hpf');
        this._onVolumeChange();
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new WaveformApp();
});
