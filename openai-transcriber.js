// A helper script to capture, process, and stream audio to the OpenAI Whisper API.

export class OpenAITranscriber {
    constructor(apiKey) {
        console.log("Transcriber: Initialized with API key.");
        this.apiKey = apiKey;
        this.mediaRecorder = null;
        this.audioChunks = [];
        this.onTranscriptionUpdate = null;
        this.isTranscribing = false;
        this.stream = null;
    }

    async start(stream) {
        if (!stream) {
            throw new Error("A media stream is required to start transcription.");
        }
        this.stream = stream;
        console.log("Transcriber: Start called with a media stream.");

        if (!MediaRecorder.isTypeSupported('audio/webm')) {
            console.error('Transcriber: audio/webm is not supported on this browser.');
            alert('audio/webm is not supported on this browser.');
            return;
        }

        this.mediaRecorder = new MediaRecorder(this.stream, { mimeType: 'audio/webm' });
        this.audioChunks = [];
        this.isTranscribing = true;
        console.log("Transcriber: MediaRecorder created for audio/webm.");

        this.mediaRecorder.addEventListener("dataavailable", event => {
            console.log("Transcriber: dataavailable event fired.");
            this.audioChunks.push(event.data);
            this.sendToOpenAI();
        });

        this.mediaRecorder.addEventListener("stop", () => {
            console.log("Transcriber: MediaRecorder stopped.");
        });

        // Every 3 seconds, send the collected audio
        this.mediaRecorder.start(3000);
        console.log("Transcriber: MediaRecorder started with 3-second intervals.");
    }

    stop() {
        if (this.mediaRecorder && this.isTranscribing) {
            console.log("Transcriber: Stop called.");
            this.mediaRecorder.stop();
            this.isTranscribing = false;
            // Clean up the stream tracks
            if (this.stream) {
                this.stream.getTracks().forEach(track => track.stop());
                console.log("Transcriber: Media stream tracks stopped.");
            }
        }
    }

    async sendToOpenAI() {
        if (this.audioChunks.length === 0) {
            console.log("Transcriber: sendToOpenAI called but no audio chunks to send.");
            return;
        }

        console.log("Transcriber: Preparing to send audio to OpenAI.");
        const audioBlob = new Blob(this.audioChunks);
        this.audioChunks = []; 

        const formData = new FormData();
        formData.append("file", audioBlob, "audio.webm");
        formData.append("model", "whisper-1");
        
        try {
            console.log("Transcriber: Fetching OpenAI API...");
            const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${this.apiKey}`
                },
                body: formData
            });

            const result = await response.json();
            console.log("Transcriber: Received response from OpenAI:", result);

            if (result.text && this.onTranscriptionUpdate) {
                this.onTranscriptionUpdate(result.text);
            }
            if (result.error) {
                console.error("Transcriber: OpenAI API Error:", result.error.message);
                if (this.onTranscriptionUpdate) {
                    this.onTranscriptionUpdate(`[API Error: ${result.error.message}]`);
                }
                this.stop();
            }

        } catch (error) {
            console.error("Transcriber: Error sending audio to OpenAI:", error);
            if (this.onTranscriptionUpdate) {
                this.onTranscriptionUpdate('[Network Error]');
            }
            this.stop();
        }
    }
}
