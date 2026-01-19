/**
 * Waveform Renderer - Canvas-based waveform visualization
 * Handles waveform drawing, selection overlay, hit points, and timeline ruler
 */
class WaveformRenderer {
    constructor(canvas, overlayCanvas, rulerCanvas) {
        this.canvas = canvas;
        this.overlayCanvas = overlayCanvas;
        this.rulerCanvas = rulerCanvas;

        this.ctx = canvas.getContext('2d');
        this.overlayCtx = overlayCanvas.getContext('2d');
        this.rulerCtx = rulerCanvas.getContext('2d');

        this.audioBuffer = null;
        this.waveformData = null;
        this.duration = 0;

        // View settings
        this.zoom = 1;
        this.scrollOffset = 0;
        this.pixelsPerSecond = 100;

        // Selection markers (in seconds)
        this.selectionStart = 0;
        this.selectionEnd = 0;

        // Hit points (array of time values in seconds)
        this.hitPoints = [];

        // Playhead position (in seconds)
        this.playheadPosition = 0;

        // Colors
        this.colors = {
            background: '#0d1b2a',
            waveform: '#4cc9f0',
            waveformLight: '#7dd3fc',
            selection: 'rgba(74, 158, 255, 0.2)',
            selectionBorder: 'rgba(74, 158, 255, 0.5)',
            centerLine: 'rgba(255, 255, 255, 0.1)',
            hitPoint: '#c084fc',
            rulerBg: '#16213e',
            rulerText: '#a0a0b8',
            rulerLine: '#2a2a4a'
        };

        // Cached waveform image for performance
        this._waveformCache = null;
        this._cacheParams = null;

        this._setupCanvas();
        this._bindResize();
    }

    _setupCanvas() {
        this._resizeCanvas();
    }

    _bindResize() {
        this._resizeObserver = new ResizeObserver(() => {
            this._resizeCanvas();
            this.render();
        });
        this._resizeObserver.observe(this.canvas.parentElement);
    }

    _resizeCanvas() {
        const container = this.canvas.parentElement;
        const rect = container.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;

        // Main canvas
        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;
        this.canvas.style.width = `${rect.width}px`;
        this.canvas.style.height = `${rect.height}px`;
        this.ctx.scale(dpr, dpr);

        // Overlay canvas
        this.overlayCanvas.width = rect.width * dpr;
        this.overlayCanvas.height = rect.height * dpr;
        this.overlayCanvas.style.width = `${rect.width}px`;
        this.overlayCanvas.style.height = `${rect.height}px`;
        this.overlayCtx.scale(dpr, dpr);

        // Ruler canvas
        if (this.rulerCanvas) {
            const rulerRect = this.rulerCanvas.parentElement.getBoundingClientRect();
            this.rulerCanvas.width = rulerRect.width * dpr;
            this.rulerCanvas.height = rulerRect.height * dpr;
            this.rulerCanvas.style.width = `${rulerRect.width}px`;
            this.rulerCanvas.style.height = `${rulerRect.height}px`;
            this.rulerCtx.scale(dpr, dpr);
        }

        this.width = rect.width;
        this.height = rect.height;

        // Invalidate cache
        this._waveformCache = null;
    }

    setAudioBuffer(audioBuffer) {
        this.audioBuffer = audioBuffer;
        this.duration = audioBuffer ? audioBuffer.duration : 0;
        this.selectionStart = 0;
        this.selectionEnd = this.duration;
        this._waveformCache = null;
        this._generateWaveformData();
        this._calculateZoom();
        this.render();
    }

    _generateWaveformData() {
        if (!this.audioBuffer) {
            this.waveformData = null;
            return;
        }

        const channelData = this.audioBuffer.getChannelData(0);
        const sampleRate = this.audioBuffer.sampleRate;
        const samplesPerPixel = Math.ceil(sampleRate / this.pixelsPerSecond);
        const numPixels = Math.ceil(channelData.length / samplesPerPixel);

        this.waveformData = {
            peaks: new Float32Array(numPixels),
            troughs: new Float32Array(numPixels),
            rms: new Float32Array(numPixels)
        };

        for (let i = 0; i < numPixels; i++) {
            const start = i * samplesPerPixel;
            const end = Math.min(start + samplesPerPixel, channelData.length);

            let max = -1;
            let min = 1;
            let sum = 0;

            for (let j = start; j < end; j++) {
                const sample = channelData[j];
                if (sample > max) max = sample;
                if (sample < min) min = sample;
                sum += sample * sample;
            }

            this.waveformData.peaks[i] = max;
            this.waveformData.troughs[i] = min;
            this.waveformData.rms[i] = Math.sqrt(sum / (end - start));
        }
    }

    _calculateZoom() {
        if (!this.duration || !this.width) return;

        // Calculate pixels per second to fit the waveform
        this.pixelsPerSecond = this.width / this.duration;
        this._waveformCache = null;
    }

    setZoom(zoom) {
        const oldZoom = this.zoom;
        this.zoom = Math.max(0.1, Math.min(zoom, 50));

        if (this.duration) {
            this.pixelsPerSecond = (this.width * this.zoom) / this.duration;
            this._waveformCache = null;
            this._generateWaveformData();
        }

        // Keep center point stable during zoom
        if (oldZoom !== this.zoom) {
            const centerTime = this.scrollOffset + (this.width / 2) / (this.pixelsPerSecond / this.zoom * oldZoom);
            this.scrollOffset = Math.max(0, centerTime * this.pixelsPerSecond - this.width / 2);
        }

        this.render();
    }

    zoomIn() {
        this.setZoom(this.zoom * 1.5);
    }

    zoomOut() {
        this.setZoom(this.zoom / 1.5);
    }

    zoomToFit() {
        this.zoom = 1;
        this.scrollOffset = 0;
        this._calculateZoom();
        this._generateWaveformData();
        this.render();
    }

    getZoomPercent() {
        return Math.round(this.zoom * 100);
    }

    setSelection(start, end) {
        this.selectionStart = Math.max(0, Math.min(start, this.duration));
        this.selectionEnd = Math.max(0, Math.min(end, this.duration));
        this.renderOverlay();
    }

    setHitPoints(hitPoints) {
        this.hitPoints = hitPoints || [];
        this.renderOverlay();
    }

    setPlayheadPosition(position) {
        this.playheadPosition = position;
    }

    // Convert time to x position
    timeToX(time) {
        return (time * this.pixelsPerSecond) - this.scrollOffset;
    }

    // Convert x position to time
    xToTime(x) {
        return (x + this.scrollOffset) / this.pixelsPerSecond;
    }

    render() {
        this._renderWaveform();
        this._renderRuler();
        this.renderOverlay();
    }

    _renderWaveform() {
        const ctx = this.ctx;
        const width = this.width;
        const height = this.height;

        // Clear canvas
        ctx.fillStyle = this.colors.background;
        ctx.fillRect(0, 0, width, height);

        if (!this.waveformData) return;

        // Draw center line
        ctx.strokeStyle = this.colors.centerLine;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();

        // Draw waveform
        const { peaks, troughs, rms } = this.waveformData;
        const centerY = height / 2;
        const amplitude = height * 0.45;

        // Calculate visible range
        const startPixel = Math.floor(this.scrollOffset);
        const endPixel = Math.min(peaks.length, Math.ceil(this.scrollOffset + width));

        // Draw filled waveform (peaks and troughs)
        ctx.fillStyle = this.colors.waveform;
        ctx.beginPath();

        // Top part (peaks)
        for (let i = startPixel; i < endPixel; i++) {
            const x = i - this.scrollOffset;
            const y = centerY - peaks[i] * amplitude;
            if (i === startPixel) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }

        // Bottom part (troughs) - reverse direction
        for (let i = endPixel - 1; i >= startPixel; i--) {
            const x = i - this.scrollOffset;
            const y = centerY - troughs[i] * amplitude;
            ctx.lineTo(x, y);
        }

        ctx.closePath();
        ctx.fill();

        // Draw RMS overlay for visual depth
        ctx.fillStyle = this.colors.waveformLight;
        ctx.globalAlpha = 0.4;
        ctx.beginPath();

        for (let i = startPixel; i < endPixel; i++) {
            const x = i - this.scrollOffset;
            const rmsVal = rms[i];
            const y = centerY - rmsVal * amplitude;
            if (i === startPixel) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }

        for (let i = endPixel - 1; i >= startPixel; i--) {
            const x = i - this.scrollOffset;
            const rmsVal = rms[i];
            const y = centerY + rmsVal * amplitude;
            ctx.lineTo(x, y);
        }

        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
    }

    renderOverlay() {
        const ctx = this.overlayCtx;
        const width = this.width;
        const height = this.height;

        // Clear overlay
        ctx.clearRect(0, 0, width, height);

        if (!this.duration) return;

        // Draw selection region
        const selStartX = this.timeToX(this.selectionStart);
        const selEndX = this.timeToX(this.selectionEnd);

        // Draw unselected regions (dimmed)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        if (selStartX > 0) {
            ctx.fillRect(0, 0, selStartX, height);
        }
        if (selEndX < width) {
            ctx.fillRect(selEndX, 0, width - selEndX, height);
        }

        // Draw selection highlight
        ctx.fillStyle = this.colors.selection;
        ctx.fillRect(selStartX, 0, selEndX - selStartX, height);

        // Draw hit points
        ctx.strokeStyle = this.colors.hitPoint;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);

        for (const hitPoint of this.hitPoints) {
            const x = this.timeToX(hitPoint);
            if (x >= 0 && x <= width) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, height);
                ctx.stroke();

                // Draw hit point marker at top
                ctx.setLineDash([]);
                ctx.fillStyle = this.colors.hitPoint;
                ctx.beginPath();
                ctx.arc(x, 8, 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.setLineDash([4, 4]);
            }
        }

        ctx.setLineDash([]);
    }

    _renderRuler() {
        if (!this.rulerCanvas) return;

        const ctx = this.rulerCtx;
        const canvas = this.rulerCanvas;
        const width = canvas.width / (window.devicePixelRatio || 1);
        const height = canvas.height / (window.devicePixelRatio || 1);

        // Clear
        ctx.fillStyle = this.colors.rulerBg;
        ctx.fillRect(0, 0, width, height);

        if (!this.duration) return;

        // Determine tick intervals based on zoom
        const pixelsPerSecond = this.pixelsPerSecond;
        let majorInterval, minorInterval;

        if (pixelsPerSecond > 500) {
            majorInterval = 0.1;
            minorInterval = 0.01;
        } else if (pixelsPerSecond > 200) {
            majorInterval = 0.5;
            minorInterval = 0.1;
        } else if (pixelsPerSecond > 100) {
            majorInterval = 1;
            minorInterval = 0.25;
        } else if (pixelsPerSecond > 50) {
            majorInterval = 2;
            minorInterval = 0.5;
        } else if (pixelsPerSecond > 20) {
            majorInterval = 5;
            minorInterval = 1;
        } else {
            majorInterval = 10;
            minorInterval = 2;
        }

        // Calculate visible time range
        const startTime = this.xToTime(0);
        const endTime = this.xToTime(width);

        // Draw minor ticks
        ctx.strokeStyle = this.colors.rulerLine;
        ctx.lineWidth = 1;

        const firstMinor = Math.floor(startTime / minorInterval) * minorInterval;
        for (let t = firstMinor; t <= endTime; t += minorInterval) {
            const x = this.timeToX(t);
            if (x >= 0 && x <= width) {
                ctx.beginPath();
                ctx.moveTo(x, height - 4);
                ctx.lineTo(x, height);
                ctx.stroke();
            }
        }

        // Draw major ticks and labels
        ctx.fillStyle = this.colors.rulerText;
        ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';

        const firstMajor = Math.floor(startTime / majorInterval) * majorInterval;
        for (let t = firstMajor; t <= endTime; t += majorInterval) {
            const x = this.timeToX(t);
            if (x >= 0 && x <= width) {
                // Major tick
                ctx.strokeStyle = this.colors.rulerText;
                ctx.beginPath();
                ctx.moveTo(x, height - 10);
                ctx.lineTo(x, height);
                ctx.stroke();

                // Label
                const label = this._formatTime(t);
                ctx.fillText(label, x, height - 12);
            }
        }
    }

    _formatTime(seconds) {
        if (seconds < 60) {
            return seconds.toFixed(seconds < 1 ? 2 : 1) + 's';
        }
        const mins = Math.floor(seconds / 60);
        const secs = (seconds % 60).toFixed(1);
        return `${mins}:${secs.padStart(4, '0')}`;
    }

    // Get time position from mouse event
    getTimeFromEvent(event) {
        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        return this.xToTime(x);
    }

    // Check if click is near a marker
    isNearMarker(x, markerTime, threshold = 10) {
        const markerX = this.timeToX(markerTime);
        return Math.abs(x - markerX) < threshold;
    }

    destroy() {
        if (this._resizeObserver) {
            this._resizeObserver.disconnect();
        }
    }
}

// Export for use in other modules
window.WaveformRenderer = WaveformRenderer;
