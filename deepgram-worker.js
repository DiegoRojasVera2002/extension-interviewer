// Deepgram WebSocket worker (runs in background script context)
// This avoids CORS issues that content scripts have

export class DeepgramWorker {
    constructor() {
        this.socket = null;
        this.isConnected = false;
        this.apiKey = null;
        this.onTranscript = null;
    }

    async connect(apiKey) {
        this.apiKey = apiKey;

        return new Promise((resolve, reject) => {
            console.log('DeepgramWorker: Connecting to Deepgram WebSocket...');

            const params = new URLSearchParams({
                model: 'nova-2',
                language: 'en-US',
                punctuate: 'true',
                interim_results: 'true',
                smart_format: 'true',
                endpointing: '300',
                vad_events: 'true'
            });

            // WebSocket URL
            const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;

            // Create WebSocket with token authentication (using subprotocol)
            // Deepgram requires: ['token', YOUR_API_KEY]
            this.socket = new WebSocket(url, ['token', this.apiKey]);

            console.log('DeepgramWorker: WebSocket created with token authentication');

            this.socket.onopen = () => {
                console.log('DeepgramWorker: ✅ Connected to Deepgram WebSocket');
                this.isConnected = true;
                resolve();
            };

            this.socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    console.log('DeepgramWorker: 📥 Message received:', data.type);

                    if (data.type === 'Results') {
                        const transcript = data.channel?.alternatives?.[0]?.transcript;
                        const isFinal = data.is_final || data.speech_final;

                        console.log('DeepgramWorker: 📝 Transcript:', {transcript, isFinal});

                        if (transcript && transcript.trim() && this.onTranscript) {
                            this.onTranscript(transcript, isFinal);
                        }
                    }
                } catch (error) {
                    console.error('DeepgramWorker: Error parsing message:', error);
                }
            };

            this.socket.onerror = (error) => {
                console.error('DeepgramWorker: ❌ WebSocket error:', error);
                console.error('DeepgramWorker: Error details:', {
                    readyState: this.socket?.readyState,
                    url: url
                });
                reject(new Error('Failed to connect to Deepgram. Check API key and credits.'));
            };

            this.socket.onclose = (event) => {
                console.error('DeepgramWorker: ❌ WebSocket closed:', {
                    code: event.code,
                    reason: event.reason,
                    wasClean: event.wasClean
                });
                this.isConnected = false;

                // Reject if connection fails during setup
                if (event.code === 1006) {
                    reject(new Error(`Connection failed (code 1006). Possible causes: Invalid API key, no credits, or network issue.`));
                } else if (event.code !== 1000) {
                    reject(new Error(`Connection closed with code ${event.code}: ${event.reason || 'Unknown reason'}`));
                }
            };
        });
    }

    sendAudio(audioBlob) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(audioBlob);
            return true;
        }
        return false;
    }

    disconnect() {
        if (this.socket) {
            this.socket.close();
            this.socket = null;
            this.isConnected = false;
        }
    }
}
