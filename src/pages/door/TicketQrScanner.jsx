import { useEffect, useRef, useState } from "react";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import { Notice } from "../../components/ui.jsx";

async function qrReader() {
  let detector;
  try {
    const Detector = globalThis.BarcodeDetector;
    if ((await Detector?.getSupportedFormats())?.includes("qr_code")) {
      detector = new Detector({ formats: ["qr_code"] });
    }
  } catch {
    // Some browsers expose the detector without providing a QR implementation.
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let decode;
  return async (source, width, height, maxSize) => {
    const scale = Math.min(1, maxSize / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    if (detector) {
      try {
        const codes = await detector.detect(canvas);
        return codes[0]?.rawValue;
      } catch {
        detector = null;
      }
    }
    decode ??= (await import("jsqr")).default;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return decode(pixels.data, pixels.width, pixels.height)?.data;
  };
}

function cameraMessage(error) {
  if (error.name === "NotAllowedError") return "Camera access was denied. Allow it in your browser or use a ticket image.";
  if (error.name === "NotFoundError") return "No camera was found. Use a ticket image or enter the token below.";
  if (error.name === "NotReadableError") return "The camera is busy. Close other apps using it and try again.";
  return "The camera couldn’t start. Use a ticket image or enter the token below.";
}

export default function TicketQrScanner({ onScan, disabled, paused = false, onScanNext }) {
  const [cameraOn, setCameraOn] = useState(false);
  const [starting, setStarting] = useState(false);
  const [readingImage, setReadingImage] = useState(false);
  const [error, setError] = useState(null);
  const videoRef = useRef(null);
  const scanRef = useRef(onScan);
  const pausedRef = useRef(paused);
  const mounted = useRef(false);
  useEffect(() => { scanRef.current = onScan; }, [onScan]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    let stream;
    let frame;
    let stopped = false;
    let lastAttempt = 0;
    let lastCode;
    let lastSeen = 0;

    async function tick(now) {
      if (stopped) return;
      if (video.readyState < 2 || now - lastAttempt < 200) {
        frame = requestAnimationFrame(tick);
        return;
      }
      lastAttempt = now;
      try {
        const value = await read(video, video.videoWidth, video.videoHeight, 960);
        if (stopped) return;
        if (value) {
          // While paused (a result is on screen), keep the live preview running
          // but don't auto-submit until the operator taps "Scan next ticket".
          // lastSeen still updates so the just-scanned ticket isn't re-submitted
          // the instant scanning resumes if it's still held in frame.
          if (!pausedRef.current && (value !== lastCode || now - lastSeen > 900)) {
            if (scanRef.current(value)) lastCode = value;
          }
          if (value === lastCode) lastSeen = now;
        }
        frame = requestAnimationFrame(tick);
      } catch {
        if (!stopped) {
          setError("The camera image couldn’t be read. Try scanning a ticket image.");
          setCameraOn(false);
        }
      }
    }

    let read;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        read = await qrReader();
        if (stopped) return;
        await video.play();
        if (stopped) return;
        setStarting(false);
        frame = requestAnimationFrame(tick);
      } catch (err) {
        if (!stopped) {
          setError(cameraMessage(err));
          setCameraOn(false);
        }
      }
    }

    function stopWhenHidden() {
      if (document.hidden) setCameraOn(false);
    }
    document.addEventListener("visibilitychange", stopWhenHidden);
    start();
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", stopWhenHidden);
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [cameraOn]);

  function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera scanning requires HTTPS or localhost. You can still enter the token below.");
      return;
    }
    setError(null);
    setStarting(true);
    setCameraOn(true);
  }

  async function scanImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setCameraOn(false);
    setError(null);
    setReadingImage(true);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const read = await qrReader();
      const value = await read(img, img.naturalWidth, img.naturalHeight, 1600);
      if (!mounted.current) return;
      if (!value) setError("No QR code was found. Use a clear image of one ticket.");
      else if (!scanRef.current(value)) setError("Wait for the current check-in to finish and try again.");
    } catch {
      if (mounted.current) setError("This image couldn’t be read. Try a JPEG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
      if (mounted.current) setReadingImage(false);
    }
  }

  return (
    <section className="door-camera" aria-label="Scan a ticket QR code">
      <div className="door-camera-view">
        {cameraOn && <video ref={videoRef} muted playsInline aria-label="Live ticket scanner camera" />}
        <span className="door-camera-guide" aria-hidden="true">
          <i /><i /><i /><i />
          {!cameraOn && <AdminIcon name="ticket" />}
        </span>
        {cameraOn && paused && (
          <div className="door-camera-next">
            <button type="button" className="btn btn-primary" onClick={onScanNext} autoFocus>
              <AdminIcon name="refresh" /> Scan next ticket
            </button>
          </div>
        )}
        <span className="door-camera-caption" role="status">
          {cameraOn ? (paused ? "Scan recorded — tap Scan next ticket" : starting ? "Starting camera…" : "Hold one QR code inside the frame") : "Scan one ticket at a time"}
        </span>
      </div>
      <div className="door-camera-actions">
        {cameraOn
          ? <button type="button" className="btn btn-secondary" onClick={() => setCameraOn(false)}>Stop camera</button>
          : <button type="button" className="btn btn-primary" onClick={openCamera} disabled={disabled || readingImage}>Start camera</button>}
        <label className="btn btn-secondary door-image-input">
          {readingImage ? "Reading image…" : "Scan ticket image"}
          <input type="file" accept="image/*" aria-label="Scan ticket image" disabled={disabled || readingImage} onChange={scanImage} />
        </label>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
    </section>
  );
}
