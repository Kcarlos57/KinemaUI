
/* ============================================
   JAVASCRIPT CODE - This is where all the magic happens!
   
   If you're new to programming:
   - Variables store data (like boxes holding values)
   - Functions are reusable blocks of code (like recipes)
   - Objects are containers for related data and functions
   - Arrays are lists of items: [item1, item2, item3]
   - The 'const' keyword means the variable can't be reassigned
   - The 'let' keyword means the variable CAN be changed later
   ============================================ */

// ===== STEP 1: GET REFERENCES TO HTML ELEMENTS =====
// These variables store references to elements so we can interact with them

const videoElement = document.getElementById('videoElement'); // The <video> tag
const canvas = document.getElementById('canvas');             // The <canvas> tag
const ctx = canvas.getContext('2d'); // The "context" lets us draw on canvas (like a paintbrush)

// Get references to all the info display divs
const statusElement = document.getElementById('status');
const handDataElement = document.getElementById('handData');
const gestureDataElement = document.getElementById('gestureData');
const distanceDataElement = document.getElementById('distanceData');
const audioVizElement = document.getElementById('audioViz');
const audioLevelsElement = document.getElementById('audioLevels');
const debugOutput = document.getElementById('debugOutput');
const DEBUG_MAX_LINES = 48;

// ===== STEP 2: DECLARE GLOBAL VARIABLES =====
// These variables store the state (current condition) of our application

let handLandmarks = null;      // Will store detected hand positions (null = none detected)
let animationFrame = 0;        // Counter that increases every frame (for animations)
let currentGesture = 'NONE';   // String storing what gesture is currently detected

// Object storing which visual effects are ON (true) or OFF (false)
const effects = {
    skeleton: true,   // Draw connecting lines between hand landmarks
    nodes: true,      // Draw circular nodes at fingertips
    data: true,       // Draw 3D data visualization cube
    music: true       // Generate music from hand movements
};

// ===== STEP 2B: WEB AUDIO API SETUP =====
// The Web Audio API lets us generate and manipulate sound
// Think of it like a synthesizer that we control with JavaScript

let audioContext = null;       // The main audio engine (created when user interacts)
let masterGain = null;         // Master volume control

// Store oscillator nodes for each finger ON EACH HAND
// Now we track left hand and right hand separately!
const fingerOscillators = {
    left: {
        thumb: null,
        index: null,
        middle: null,
        ring: null,
        pinky: null
    },
    right: {
        thumb: null,
        index: null,
        middle: null,
        ring: null,
        pinky: null
    }
};

// Store gain nodes for each finger (volume control per finger per hand)
const fingerGains = {
    left: {
        thumb: null,
        index: null,
        middle: null,
        ring: null,
        pinky: null
    },
    right: {
        thumb: null,
        index: null,
        middle: null,
        ring: null,
        pinky: null
    }
};

// Track whether audio has been initialized (needs user interaction first)
let audioInitialized = false;

// Audio visualization buffer - stores data for left and right hands
const audioDataBuffer = {
    left: null,
    right: null
};

// ===== STEP 3: DEFINE HELPER FUNCTIONS =====

/**
* logDebug - Write debug info to the on-screen panel
* @param {string} fn - Function name
* @param {string} msg - Debug message
* @param {string} level - info | warn | error
*/
function logDebug(fn, msg, level = 'info') {
    const line = document.createElement('div');
    line.className = `debug-line debug-${level}`;
    line.innerHTML = `<span class="debug-func">[${fn}]</span> ${msg}`;

    debugOutput.appendChild(line);

    // Auto-scroll to bottom
    debugOutput.scrollTop = debugOutput.scrollHeight;

    // Cap total lines
    while (debugOutput.children.length > DEBUG_MAX_LINES) {
        debugOutput.removeChild(debugOutput.firstChild);
    }
}

/**
 * toggleEffect - Turn a visual effect ON or OFF
 * @param {string} effect - Name of the effect to toggle ('skeleton', 'nodes', etc.)
 * 
 * This function is called when you click one of the control buttons
 */
function toggleEffect(effect) {
    logDebug('toggleEffect', `Toggling effect: ${effect}`);
    // Flip the boolean value (true → false, false → true)
    effects[effect] = !effects[effect];
    
    // Update the button's visual appearance
    // 'event.target' automatically refers to the button that was clicked
    const btn = event.target;
    btn.classList.toggle('active'); // Add or remove 'active' CSS class

    logDebug(
        'toggleEffect',
        `${effect} is now ${effects[effect] ? 'ON' : 'OFF'}`
    );
}

/**
 * toggleMusic - Toggle music generation on/off
 * Special handling because audio needs user interaction to start
 */
function toggleMusic() {
    // First time: initialize audio (browsers require user interaction)
    if (!audioInitialized) {
        initAudio();
    }
    
    // Toggle the music effect
    effects.music = !effects.music;
    
    // Update button appearance
    const btn = event.target;
    btn.classList.toggle('active');
    
    // Show or hide audio visualizer
    audioVizElement.style.display = effects.music ? 'block' : 'none';
    
    // Mute or unmute all oscillators
    if (effects.music) {
        // Turn music on - oscillators will be controlled by hand positions
        console.log('Music enabled');
    } else {
        // Turn music off - mute all oscillators
        muteAll();
    }
}

/**
 * initializeAudio - Set up the Web Audio API
 * Creates the audio context and all the sound generators
 * NOW WITH DUAL-HAND SUPPORT!
 * 
 * This only needs to run once, when the user first enables music
 */
function initAudio() {
    logDebug('initializeAudio', 'Initializing Web Audio API');
    // Create the audio context (the main audio engine)
    // AudioContext is the Web Audio API's main interface
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    
    // Create master gain node (master volume control)
    // This controls the final output volume
    masterGain = audioContext.createGain();
    masterGain.gain.value = 0.25; // Set to 25% volume (lower since we have 2 hands now)
    masterGain.connect(audioContext.destination); // Connect to speakers
    logDebug('initializeAudio', 'AudioContext + masterGain created');

    
    // ===== CREATE OSCILLATORS FOR BOTH HANDS =====
    // Left hand = melodic/harmonic tones
    // Right hand = percussive/bass tones (different timbres)
    
    const hands = ['left', 'right'];
    const fingers = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    
    // Different waveforms for each hand to distinguish them sonically
    // Left hand: More melodic, smooth waveforms
    const leftWaveforms = ['sine', 'triangle', 'sine', 'triangle', 'sine'];
    // Right hand: More textured, buzzy waveforms
    const rightWaveforms = ['sawtooth', 'square', 'sawtooth', 'square', 'triangle'];
    
    hands.forEach((hand) => {
        const waveforms = hand === 'left' ? leftWaveforms : rightWaveforms;
        
        fingers.forEach((finger, i) => {
            // Create oscillator (sound generator)
            const osc = audioContext.createOscillator();
            osc.type = waveforms[i]; // Different waveform for each finger
            // Waveforms create different timbres (sound qualities):
            // - sine: pure, smooth tone (like a flute)
            // - triangle: slightly buzzy, warm (like a clarinet)
            // - square: hollow, woody (like early video games)
            // - sawtooth: bright, brassy (like a synth lead)
            
            osc.frequency.value = 220; // Start at A3 (220 Hz)
            osc.start(); // Start oscillating immediately (but silent until gain > 0)
            
            // Create gain node (volume control for this finger)
            const gain = audioContext.createGain();
            gain.gain.value = 0; // Start silent
            
            // Connect: oscillator → gain → master → speakers
            osc.connect(gain);
            gain.connect(masterGain);
            
            // Store in our tracking objects
            fingerOscillators[hand][finger] = osc;
            fingerGains[hand][finger] = gain;
        });
    });
    
    audioInitialized = true;
    console.log('Audio initialized successfully - Dual hand mode enabled!');
    logDebug('initializeAudio', 'Audio initialized successfully');
}

/**
 * muteAllOscillators - Silence all finger oscillators on both hands
 * Called when music is turned off
 */
function muteAll() {
    if (!audioInitialized) return;
    
    const hands = ['left', 'right'];
    const fingers = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    
    hands.forEach(hand => {
        fingers.forEach(finger => {
            if (fingerGains[hand][finger]) {
                // Smoothly fade to silence over 0.1 seconds
                fingerGains[hand][finger].gain.setTargetAtTime(0, audioContext.currentTime, 0.1);
            }
        });
    });
}

/**
 * updateMusicFromHand - Generate music based on hand position
 * @param {Array} landmarks - The 21 hand landmark points
 * @param {string} handType - "left" or "right"
 * 
 * This is the magic function that turns hand movements into sound!
 * NOW SUPPORTS BOTH HANDS SIMULTANEOUSLY!
 * 
 * How it works:
 * 1. Calculate distance from each fingertip to palm center
 * 2. Map distance to musical pitch (frequency in Hz)
 * 3. Map distance to volume (louder when farther)
 * 4. Update the oscillators in real-time
 * 
 * Left hand = Higher frequency range (melody)
 * Right hand = Lower frequency range (bass/harmony)
 */
function updateMusic(landmarks, handType) {
    if (!audioInitialized || !effects.music) return;
    
    // Get palm center position (landmark 9 is middle finger base)
    const palmCenter = landmarks[9];
    
    // Define which fingertips we're using
    // Format: [fingerName, landmarkIndex]
    const fingerTips = [
        ['thumb', 4],   // Thumb tip
        ['index', 8],   // Index tip
        ['middle', 12], // Middle tip
        ['ring', 16],   // Ring tip
        ['pinky', 20]   // Pinky tip
    ];
    
    // ===== DIFFERENT BASE FREQUENCIES FOR EACH HAND =====
    // Left hand plays HIGHER notes (melody/lead)
    // Right hand plays LOWER notes (bass/rhythm)
    // This creates a natural separation in the stereo field!
    
    const baseFrequencies = {
        left: {
            thumb: 220,   // A3 - Mid bass
            index: 330,   // E4 - Mid
            middle: 440,  // A4 - Standard A
            ring: 550,    // C#5 - Mid-high
            pinky: 660    // E5 - High
        },
        right: {
            thumb: 110,   // A2 - Deep bass
            index: 165,   // E3 - Bass
            middle: 220,  // A3 - Low mid
            ring: 275,    // C#4 - Mid
            pinky: 330    // E4 - Upper mid
        }
    };
    
    // Store audio info for visualization
    let audioInfo = [];
    
    // Process each finger
    fingerTips.forEach(([fingerName, tipIndex]) => {
        const fingerTip = landmarks[tipIndex];
        
        // ===== CALCULATE DISTANCE FROM FINGERTIP TO PALM =====
        // Using 3D distance formula: √(Δx² + Δy² + Δz²)
        const dx = fingerTip.x - palmCenter.x;
        const dy = fingerTip.y - palmCenter.y;
        const dz = fingerTip.z - palmCenter.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        
        // ===== MAP DISTANCE TO PITCH =====
        // When finger is close to palm: lower pitch (base frequency)
        // When finger is far from palm: higher pitch (up to 3x base frequency)
        // We multiply the base frequency by a scaling factor
        
        // Typical distance range is 0 to 0.3 (normalized coordinates)
        // We'll map this to a pitch multiplier of 1x to 3x
        const pitchMultiplier = 1 + (distance * 8); // Range: 1 to ~3.4
        const frequency = baseFrequencies[handType][fingerName] * pitchMultiplier;
        
        // Clamp frequency to reasonable range (20 Hz to 2000 Hz)
        const clampedFreq = Math.max(20, Math.min(2000, frequency));
        
        // ===== MAP DISTANCE TO VOLUME =====
        // When finger is extended (far from palm): louder
        // When finger is curled (close to palm): quieter
        
        // Map distance (0 to 0.3) to volume (0 to 0.4)
        // Slightly lower max volume since we have 2 hands now
        let volume = distance * 1.3; // Scale up the effect
        volume = Math.max(0, Math.min(0.4, volume)); // Clamp to 0-0.4
        
        // ===== UPDATE THE OSCILLATOR =====
        const osc = fingerOscillators[handType][fingerName];
        const gain = fingerGains[handType][fingerName];
        
        if (osc && gain) {
            // Smoothly transition to new frequency
            // setTargetAtTime creates a smooth exponential curve
            // Parameters: (target, startTime, timeConstant)
            osc.frequency.setTargetAtTime(
                clampedFreq,              // Target frequency
                audioContext.currentTime,  // Start now
                0.05                       // Smooth over 50ms
            );
            
            // Smoothly transition to new volume
            gain.gain.setTargetAtTime(
                volume,
                audioContext.currentTime,
                0.05
            );
            
            // Store for visualization
            audioInfo.push({
                hand: handType,
                finger: fingerName,
                freq: Math.round(clampedFreq),
                volume: volume,
                distance: distance.toFixed(3)
            });
        }
    });
    
    // Update visual display
    updateAudioViz(audioInfo, handType);
}

/**
 * updateAudioVisualization - Show audio levels in the UI
 * @param {Array} audioInfo - Array of objects with finger audio data
 * @param {string} handType - "left" or "right"
 */
function updateAudioViz(audioInfo, handType) {
    // Store data in buffer instead of immediately displaying
    audioDataBuffer[handType] = {
        audioInfo: audioInfo,
        handType: handType
    };
}

// New function to display buffered audio data
function displayAudioViz() {
    if (!audioLevelsElement) return;
    
    let html = '';
    
    // Display left hand first, then right hand (max 2)
    ['left', 'right'].forEach(handType => {
        if (audioDataBuffer[handType]) {
            const data = audioDataBuffer[handType];
            const handColor = handType === 'left' ? '#00d4ff' : '#ff6b00';
            const handLabel = handType === 'left' ? 'LEFT' : 'RIGHT';
            
            html += `<div style="margin: 8px 0; color: ${handColor}; font-weight: bold;">${handLabel}</div>`;
            
            data.audioInfo.forEach(info => {
                const barWidth = Math.round(info.volume * 100);
                const bar = '█'.repeat(Math.max(1, barWidth / 8));
                
                html += `<div style="margin: 2px 0; font-size: 11px;">
                    <span style="display: inline-block; width: 45px; color: ${handColor};">${info.finger}:</span>
                    <span style="color: #00ff8c;">${bar}</span>
                    <span style="color: #666; font-size: 9px; margin-left: 5px;">${info.freq}Hz</span>
                </div>`;
            });
        }
    });
    
    audioLevelsElement.innerHTML = html;
}

/**
 * resizeCanvas - Make canvas match the window size
 * 
 * This ensures our drawing area is always the full window size
 */
function resizeCanvas() {
    canvas.width = window.innerWidth;   // Match window width
    canvas.height = window.innerHeight; // Match window height
}

// Call it once when page loads
resizeCanvas();

// Call it again whenever the window is resized
window.addEventListener('resize', resizeCanvas);

// ============================================
// STEP 4: SETUP MEDIAPIPE HANDS
// 
// MediaPipe is Google's AI library for hand tracking
// It analyzes video frames and finds hand positions
// ============================================

/**
 * Create a new Hands object (the AI detector)
 */
const hands = new Hands({
    // Tell MediaPipe where to find its model files on the internet
    locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
    }
});

/**
 * Configure how MediaPipe should work
 * These settings balance speed vs accuracy
 */
hands.setOptions({
    maxNumHands: 2,              // Track up to 2 hands at once
    modelComplexity: 1,          // 0=fastest but less accurate, 1=balanced, 2=slowest but very accurate
    minDetectionConfidence: 0.7, // How confident it needs to be to detect a hand (0.7 = 70%)
    minTrackingConfidence: 0.7   // How confident it needs to be to keep tracking (0.7 = 70%)
});

/**
 * Set the callback function
 * This tells MediaPipe which function to call every time it detects hands
 * We'll define the onResults function later
 */
hands.onResults(onResults);

// ===== SETUP CAMERA =====

/**
 * Initialize the webcam and connect it to MediaPipe
 * The Camera class is provided by MediaPipe's camera_utils library
 */
const camera = new Camera(videoElement, {
    /**
     * onFrame - This function runs for EVERY video frame (30-60 times per second!)
     */
    onFrame: async () => {
        // 'await' pauses execution until the send() completes
        // This sends the current video frame to MediaPipe for analysis
        await hands.send({ image: videoElement });
    },
    width: 1280,   // Camera resolution width in pixels
    height: 720    // Camera resolution height in pixels
});

/**
 * Start the camera
 * .then() runs code after the camera starts successfully
 */
camera.start().then(() => {
    statusElement.textContent = 'ACTIVE'; // Update status text
});

// ============================================
// STEP 5: MAIN PROCESSING FUNCTION
// 
// This function runs every time MediaPipe detects hands
// It's the heart of the program!
// ============================================

/**
 * onResults - Called by MediaPipe with hand detection results
 * @param {Object} results - Contains all detected hand data
 *   - results.multiHandLandmarks: Array of hands, each with 21 landmark points
 *   - results.multiHandedness: Array telling us if each hand is left or right
 */
function onResults(results) {
    logDebug(
        'onResults',
        `Hands detected: ${results.multiHandLandmarks?.length || 0}`
    );
        // Clear audio visualization buffer
    audioDataBuffer.left = null;
    audioDataBuffer.right = null;
    
    ctx.save();  // Save current canvas state (styles, transformations, etc.)
    
    // Clear the entire canvas (erase the previous frame)
    // This prevents trails/ghosting from previous drawings
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // ===== PROCESS DETECTED HANDS =====
    
    // Check if MediaPipe actually detected any hands
    // results.multiHandLandmarks is an array - if it exists and has items, we detected hands!
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        
        // Store the detected hand data in our global variable
        handLandmarks = results.multiHandLandmarks;
        
        // Loop through each detected hand
        // handIndex will be 0 for first hand, 1 for second hand, etc.
        results.multiHandLandmarks.forEach((landmarks, handIndex) => {
            
            // Get whether this is a "Left" or "Right" hand
            const handedness = results.multiHandedness[handIndex].label;
            logDebug('onResults', `Processing ${handedness} hand`);
            
            // Analyze the hand landmarks to detect what gesture it's making
            const gesture = detectGesture(landmarks);
            logDebug('detectGesture', `${handedness} → ${gesture}`);
            
            // For the first hand only (handIndex === 0), update the gesture display
            if (handIndex === 0) {
                currentGesture = gesture;
                updateGestureUI(gesture);
            }

            // Draw all the visual effects for this hand!
            drawHand(landmarks, handedness, gesture);

            // ===== GENERATE MUSIC FROM HAND POSITION =====
            // Now we process BOTH hands for music!
            // Determine which hand this is (left or right)
            const handType = handedness.toLowerCase(); // "Left" or "Right" → "left" or "right"
            updateMusic(landmarks, handType);
        });

        // Update the info display with number of detected hands
        handDataElement.innerHTML = `Hands: ${results.multiHandLandmarks.length}`;
        
        // ===== CALCULATE DISTANCE BETWEEN TWO HANDS =====
        // Only if exactly 2 hands are detected
        if (results.multiHandLandmarks.length === 2) {
            const dist = getHandDist(
                results.multiHandLandmarks[0], // First hand
                results.multiHandLandmarks[1]  // Second hand
            );
            // Show distance with 2 decimal places
            distanceDataElement.innerHTML = `Distance: ${dist.toFixed(2)}m`;
        }
        
    } else {
        // No hands detected - clear everything
        handLandmarks = null;
        handDataElement.innerHTML = 'No hands detected';
        distanceDataElement.innerHTML = '';
        gestureDataElement.innerHTML = '';
        currentGesture = 'NONE';
        
        // Mute music when no hands detected
        logDebug('onResults', 'No hands detected', 'warn');
        muteAll();
    }

    ctx.restore();  // Restore canvas state
    
    // Increment our animation counter
    // This creates smooth animations by having a constantly increasing number
    
    // Display buffered audio visualization
    displayAudioViz();
    
    animationFrame++;
}

// ============================================
// STEP 6: COORDINATE CONVERSION
// 
// MediaPipe returns "normalized" coordinates (0 to 1)
// We need to convert them to actual pixel positions
// ============================================

/**
 * toCanvas - Convert MediaPipe landmark to canvas pixel coordinates
 * @param {Object} landmark - A landmark object with x, y, z properties (0-1 range)
 * @returns {Object} - Pixel coordinates {x, y, z}
 * 
 * Example: if landmark.x = 0.5 and canvas.width = 1000
 *          then result.x = 500 (center of screen)
 */
function toCanvas(landmark) {
    return {
        // Mirror the X coordinate by subtracting from 1
        // This makes the tracking feel natural (like a mirror)
        // Normal: landmark.x * canvas.width
        // Mirrored: (1 - landmark.x) * canvas.width
        x: (1 - landmark.x) * canvas.width,
        
        // Y coordinate doesn't need mirroring (up/down is same)
        y: landmark.y * canvas.height,
        
        // Z coordinate represents depth (how far forward/back from camera)
        // Negative z = closer to camera, Positive z = farther from camera
        z: landmark.z
    };
}

// ============================================
// STEP 7: DISTANCE CALCULATION
// 
// Calculate the distance between two hands using 3D math
// ============================================

/**
 * calculateHandDistance - Find distance between two hands
 * @param {Array} hand1 - First hand's landmarks (21 points)
 * @param {Array} hand2 - Second hand's landmarks (21 points)
 * @returns {number} - Distance in normalized units
 * 
 * Uses the 3D distance formula: √(Δx² + Δy² + Δz²)
 */
function getHandDist(hand1, hand2) {
    // Use the wrist position (landmark index 0) of each hand
    const wrist1 = hand1[0];
    const wrist2 = hand2[0];
    
    // Calculate difference in each dimension
    const dx = wrist1.x - wrist2.x; // Horizontal difference
    const dy = wrist1.y - wrist2.y; // Vertical difference
    const dz = wrist1.z - wrist2.z; // Depth difference
    
    // Apply Pythagorean theorem in 3D
    // Math.sqrt() calculates square root
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ============================================
// STEP 8: GESTURE DETECTION
// 
// Analyze finger positions to determine what gesture is being made
// This is simple pattern matching based on which fingers are extended
// ============================================

/**
 * detectGesture - Determine what gesture the hand is making
 * @param {Array} landmarks - Array of 21 hand landmark points
 * @returns {string} - Gesture name: 'POINTING', 'PEACE', 'OPEN PALM', 'FIST', or 'UNKNOWN'
 * 
 * How it works:
 * - Each finger has 4 landmarks (base, 2 middle joints, tip)
 * - If the tip is higher (smaller Y value) than middle joint, finger is extended
 * - Different combinations of extended fingers = different gestures
 */
function detectGesture(landmarks) {
    // Get fingertip landmark objects
    // These are references to specific positions in the landmarks array
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const middleTip = landmarks[12];
    const ringTip = landmarks[16];
    const pinkyTip = landmarks[20];
    
    // Check if each finger is extended or curled
    // A finger is "extended" if its tip Y is LESS than its knuckle Y
    // (Remember: in screen coordinates, Y increases downward!)
    
    // Index finger: compare tip (8) to knuckle (6)
    const indexExtended = indexTip.y < landmarks[6].y;
    
    // Middle finger: compare tip (12) to knuckle (10)
    const middleExtended = middleTip.y < landmarks[10].y;
    
    // Ring finger: compare tip (16) to knuckle (14)
    const ringExtended = ringTip.y < landmarks[14].y;
    
    // Pinky: compare tip (20) to knuckle (18)
    const pinkyExtended = pinkyTip.y < landmarks[18].y;

    // ===== PATTERN MATCHING - Check gesture patterns =====
    
    // POINTING: Only index finger extended, others closed
    if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
        return 'POINTING';
    }

    // PEACE/VICTORY: Index AND middle fingers extended, others closed
    if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
        return 'PEACE';
    }

    // OPEN PALM: All four fingers extended
    if (indexExtended && middleExtended && ringExtended && pinkyExtended) {
        return 'OPEN PALM';
    }

    // FIST: All fingers curled (none extended)
    if (!indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
        return 'FIST';
    }

    // If none of the above patterns match
    return 'UNKNOWN';
}

// ============================================
// STEP 9: UPDATE UI DISPLAYS
// ============================================

/**
 * updateGestureDisplay - Show detected gesture in the UI
 * @param {string} gesture - The detected gesture name
 */
function updateGestureUI(gesture) {
    // Update text in the info box
    gestureDataElement.innerHTML = `Gesture: ${gesture}`;
    
    // Show the large gesture indicator if we detected a known gesture
}

// ============================================
// STEP 10: MAIN DRAWING ORCHESTRATOR
// 
// This function coordinates drawing all visual effects for one hand
// ============================================

/**
 * drawAdvancedHand - Draw all visual effects for a hand
 * @param {Array} landmarks - 21 hand landmark points
 * @param {string} handedness - "Left" or "Right"
 * @param {string} gesture - Detected gesture name
 */
function drawHand(landmarks, handedness, gesture) {
    // Draw each effect only if it's enabled
    
    // 1. SKELETON - Connecting lines between landmarks
    if (effects.skeleton) {
        drawSkeleton(landmarks);
    }

    // 2. NODES - Circular targeting reticles at fingertips and palm
    if (effects.nodes) {
        // Fingertip landmark indices
        const fingertips = [4, 8, 12, 16, 20];
        
        // Draw a node at each fingertip
        fingertips.forEach((tipIndex, i) => {
            const tip = toCanvas(landmarks[tipIndex]);
            drawNode(tip, i, gesture); // i is used for animation offset
        });

        // Draw special marker at palm center (landmark 9 is middle finger base)
        const palmCenter = toCanvas(landmarks[9]);
        drawPalm(palmCenter, gesture);
    }

    // 3. DATA VISUALIZATION - 3D cube with info
    if (effects.data) {
        const indexTip = toCanvas(landmarks[8]); // Position near index finger
        drawDataViz(indexTip, gesture);
    }

    // 4. HAND LABEL - Text showing hand type and gesture
    const wrist = toCanvas(landmarks[0]); // Landmark 0 is always the wrist
    drawHandLabel(wrist, handedness, gesture);
}

// ============================================
// STEP 11: DRAWING FUNCTIONS
// 
// These functions do the actual drawing on the canvas
// They use the Canvas 2D API to create shapes, lines, and text
// ============================================

/**
 * drawEnhancedSkeleton - Draw the hand skeleton (connecting lines)
 * @param {Array} landmarks - 21 hand landmark points
 */
function drawSkeleton(landmarks) {
    // Define which landmarks should be connected with lines
    // Each sub-array [start, end] represents one line to draw
    const connections = [
        // Thumb (landmarks 0-4)
        [0, 1], [1, 2], [2, 3], [3, 4],
        
        // Index finger (landmarks 0, 5-8)
        [0, 5], [5, 6], [6, 7], [7, 8],
        
        // Middle finger (landmarks 0, 9-12)
        [0, 9], [9, 10], [10, 11], [11, 12],
        
        // Ring finger (landmarks 0, 13-16)
        [0, 13], [13, 14], [14, 15], [15, 16],
        
        // Pinky (landmarks 0, 17-20)
        [0, 17], [17, 18], [18, 19], [19, 20],
        
        // Palm connections (horizontal lines across palm)
        [5, 9], [9, 13], [13, 17]
    ];

    // Create a color gradient for a cooler visual effect
    // Gradients smoothly transition between colors
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#00ff8c');  // Start with green
    gradient.addColorStop(1, '#00d4ff');  // End with cyan

    // Set up drawing style for the lines
    ctx.strokeStyle = gradient;  // Use the gradient we just created
    ctx.lineWidth = 3;           // Make lines 3 pixels thick
    ctx.shadowBlur = 15;         // Add a blur effect (creates glow)
    ctx.shadowColor = '#00ff8c'; // Color of the glow

    // Loop through each connection and draw it
    connections.forEach(([start, end]) => {
        // Convert normalized coordinates to canvas pixels
        const p1 = toCanvas(landmarks[start]); // Starting point
        const p2 = toCanvas(landmarks[end]);   // Ending point

        // Draw the line
        ctx.beginPath();           // Start a new path
        ctx.moveTo(p1.x, p1.y);   // Move to starting point
        ctx.lineTo(p2.x, p2.y);   // Draw line to ending point
        ctx.stroke();              // Actually draw it

        // Draw a small dot at each joint
        ctx.fillStyle = '#00ff8c';
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, 4, 0, Math.PI * 2); // Circle with radius 4
        ctx.fill();
    });

    ctx.shadowBlur = 0;  // Turn off glow for next drawings
}

/**
 * drawAdvancedNode - Draw circular targeting reticle at a point
 * @param {Object} point - {x, y, z} pixel coordinates
 * @param {number} index - Which fingertip this is (0-4) for animation offset
 * @param {string} gesture - Current gesture (affects color)
 */
function drawNode(point, index, gesture) {
    // Calculate time value for animations
    // animationFrame increases every frame, * 0.05 slows it down
    const time = animationFrame * 0.05;
    
    // Create pulsing effect using sine wave
    // Math.sin() oscillates between -1 and +1
    // Adding different offsets (time + index) makes each finger pulse differently
    const baseRadius = 15;
    const radius = baseRadius + Math.sin(time + index) * 3; // Radius varies by ±3 pixels

    // ===== CHANGE COLOR BASED ON GESTURE =====
    let color = '#00ff8c';  // Default: neon green
    if (gesture === 'POINTING') color = '#ff00ff';  // Pink for pointing
    if (gesture === 'PEACE') color = '#00d4ff';     // Cyan for peace
    if (gesture === 'FIST') color = '#ff6b00';      // Orange for fist

    // Set drawing style
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 20;     // Amount of glow
    ctx.shadowColor = color; // Color of glow matches line color

    // ===== DRAW MULTIPLE CONCENTRIC RINGS =====
    // This creates a "targeting reticle" look
    for (let i = 0; i < 3; i++) {
        const r = radius + i * 8;  // Each ring is 8 pixels larger than previous
        ctx.beginPath();
        ctx.arc(point.x, point.y, r, 0, Math.PI * 2); // Full circle (2π radians)
        ctx.stroke();
    }

    // ===== DRAW ROTATING ARC SEGMENTS =====
    // These create the "sci-fi scanner" effect
    const segments = 4;  // Number of arc segments
    for (let i = 0; i < segments; i++) {
        // Calculate angle that rotates over time
        // The % (modulo) keeps it within 0 to 2π range
        const angle = (time * 2 + i * (Math.PI * 2 / segments)) % (Math.PI * 2);
        
        // Draw an arc (partial circle)
        ctx.beginPath();
        ctx.arc(
            point.x, point.y,  // Center point
            radius + 12,        // Radius (slightly outside main rings)
            angle,              // Start angle
            angle + Math.PI / 4 // End angle (π/4 = 45 degrees)
        );
        ctx.stroke();
    }

    // ===== DRAW CENTER CORE (filled circle) =====
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
    ctx.fill();

    // ===== DRAW CROSSHAIR =====
    const crossSize = 10;
    ctx.beginPath();
    // Horizontal line
    ctx.moveTo(point.x - crossSize, point.y);
    ctx.lineTo(point.x + crossSize, point.y);
    // Vertical line
    ctx.moveTo(point.x, point.y - crossSize);
    ctx.lineTo(point.x, point.y + crossSize);
    ctx.stroke();

    ctx.shadowBlur = 0;  // Turn off glow for next drawings
    // Draw coordinates below the finger
    ctx.fillStyle = color;
    ctx.font = '10px Courier New';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(point.x)}, ${Math.round(point.y)}`, point.x, point.y + 40);
    ctx.textAlign = 'start';  // Reset to default
}

/**
 * drawAdvancedPalmCenter - Draw concentric circles and shapes at palm
 * @param {Object} point - {x, y, z} pixel coordinates of palm center
 * @param {string} gesture - Current gesture (affects color)
 */
function drawPalm(point, gesture) {
    const time = animationFrame * 0.05; // Time value for animations
    
    // Color changes to pink if hand is fully open
    let color = '#00ff8c';
    if (gesture === 'OPEN PALM') color = '#ff00ff';

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 25;     // Extra glow for palm center
    ctx.shadowColor = color;

    // ===== DRAW PULSING CONCENTRIC CIRCLES =====
    // Each circle pulses with a different phase for cool ripple effect
    for (let i = 0; i < 4; i++) {
        // Radius increases with i, and pulses using sine wave
        const radius = 30 + i * 15 + Math.sin(time + i * 0.5) * 8;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.stroke();
    }

    // ===== DRAW ROTATING HEXAGON =====
    // A hexagon is a 6-sided polygon
    drawPolygon(point.x, point.y, 6, 50, time);

    // ===== DRAW CENTER MARKER (filled circle) =====
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
}

/**
 * drawPolygon - Helper function to draw a regular polygon
 * @param {number} x - Center X coordinate
 * @param {number} y - Center Y coordinate
 * @param {number} sides - Number of sides (3=triangle, 4=square, 6=hexagon, etc.)
 * @param {number} radius - Distance from center to each vertex
 * @param {number} rotation - Rotation angle in radians
 * 
 * How it works:
 * - A regular polygon has all sides equal length
 * - Vertices are evenly spaced around a circle
 * - We use trigonometry to calculate each vertex position
 */
function drawPolygon(x, y, sides, radius, rotation) {
    ctx.beginPath();
    
    // Loop through each vertex (corner) of the polygon
    for (let i = 0; i <= sides; i++) {
        // Calculate angle for this vertex
        // Divide full circle (2π) by number of sides to get angle between vertices
        const angle = (i / sides) * Math.PI * 2 + rotation;
        
        // Use trigonometry to convert angle & radius to X,Y coordinates
        // Math.cos(angle) gives X component
        // Math.sin(angle) gives Y component
        const px = x + Math.cos(angle) * radius;
        const py = y + Math.sin(angle) * radius;
        
        if (i === 0) {
            ctx.moveTo(px, py);  // Move to first point without drawing
        } else {
            ctx.lineTo(px, py);  // Draw line to this point
        }
    }
    
    ctx.closePath();  // Connect last point back to first
    ctx.stroke();     // Actually draw it
}

/**
 * drawEnhancedDataViz - Draw 3D wireframe cube with data labels
 * @param {Object} point - {x, y, z} pixel coordinates to position near
 * @param {string} gesture - Current gesture (not used currently, but available)
 */
function drawDataViz(point, gesture) {
    const size = 40;  // Size of cube faces
    const offset = { x: 60, y: -100 };  // Position relative to reference point
    const x = point.x + offset.x;
    const y = point.y + offset.y;
    const time = animationFrame * 0.03; // Time for animated values

    ctx.strokeStyle = '#ff6b00';  // Orange color
    ctx.lineWidth = 2;
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#ff6b00';

    // ===== DRAW 3D CUBE WIREFRAME =====
    // To create 3D illusion, we draw two squares offset from each other
    const depth = 25;  // How much to offset for depth effect
    
    // Front face of cube (closer to viewer)
    ctx.strokeRect(x, y, size, size);
    
    // Back face of cube (farther from viewer)
    // Offset up-right to create perspective effect
    ctx.strokeRect(x + depth, y - depth, size, size);
    
    // ===== DRAW CONNECTING EDGES =====
    // Connect corners of front face to corners of back face
    ctx.beginPath();
    // Top-left corner connection
    ctx.moveTo(x, y);
    ctx.lineTo(x + depth, y - depth);
    // Top-right corner
    ctx.moveTo(x + size, y);
    ctx.lineTo(x + size + depth, y - depth);
    // Bottom-left corner
    ctx.moveTo(x, y + size);
    ctx.lineTo(x + depth, y + size - depth);
    // Bottom-right corner
    ctx.moveTo(x + size, y + size);
    ctx.lineTo(x + size + depth, y + size - depth);
    ctx.stroke();

    // ===== DRAW INNER GRID =====
    // Add grid lines inside the front face for detail
    const gridLines = 3;
    for (let i = 1; i < gridLines; i++) {
        const pos = (size / gridLines) * i;  // Position of this grid line
        
        // Vertical grid line
        ctx.beginPath();
        ctx.moveTo(x + pos, y);
        ctx.lineTo(x + pos, y + size);
        ctx.stroke();
        
        // Horizontal grid line
        ctx.beginPath();
        ctx.moveTo(x, y + pos);
        ctx.lineTo(x + size, y + pos);
        ctx.stroke();
    }

    // ===== DRAW DATA LABELS =====
    ctx.font = 'bold 11px Courier New';
    ctx.fillStyle = '#ff6b00';
    
    // Static labels
    ctx.fillText('∆ data [16x]', x - 10, y + size + 25);
    
    // Animated value using sine wave (creates pulsing effect)
    // Math.sin() returns -1 to +1, we convert to 0 to 1
    // .toFixed(2) formats to 2 decimal places
    const animatedValue = (Math.sin(time) * 0.5 + 0.5).toFixed(2);
    ctx.fillText(`α ${animatedValue}x`, x - 10, y + size + 40);
    
    ctx.fillText('Operation 255', x - 10, y + size + 55);

    ctx.shadowBlur = 0;  // Turn off glow
}

/**
 * drawHandLabel - Draw text label showing hand type and gesture
 * @param {Object} point - {x, y, z} pixel coordinates for wrist position
 * @param {string} handedness - "Left" or "Right"
 * @param {string} gesture - Detected gesture name
 */
function drawHandLabel(point, handedness, gesture) {
    const x = point.x;
    const y = point.y + 60;  // Position below wrist

    ctx.font = 'bold 14px Courier New';
    ctx.fillStyle = '#00ff8c';
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#00ff8c';

    // Create the label text
    const label = `>>> ${handedness} HAND :: ${gesture}`;
    
    // Measure text width so we can size the background box correctly
    const textWidth = ctx.measureText(label).width;
    
    // Center the box around the x position
    const boxX = x - (textWidth / 2) - 10;
    
    // ===== DRAW BACKGROUND BOX =====
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';  // Semi-transparent black
    ctx.fillRect(boxX, y - 18, textWidth + 20, 28);
    // ===== DRAW BORDER AROUND BOX =====
    ctx.strokeStyle = '#00ff8c';
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, y - 18, textWidth + 20, 28);
    // ===== DRAW THE TEXT (centered) =====
    ctx.fillStyle = '#00ff8c';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y);

    ctx.shadowBlur = 0;  // Turn off glow
    ctx.textAlign = 'start';  // Reset to default
}

// ============================================
// STEP 12: GLITCH EFFECT
// 
// Randomly add glitch bars for cyberpunk aesthetic
// This runs independently every 100 milliseconds
// ============================================

/**
 * setInterval - Run a function repeatedly at fixed time intervals
 * First parameter: function to run
 * Second parameter: interval in milliseconds (1000ms = 1 second)
 */
setInterval(() => {
    // Only trigger glitch if:
    // 1. Random number > 0.92 (8% chance each time this runs)
    // 2. AND a hand is currently being tracked
    if (Math.random() > 0.92 && handLandmarks) {
        ctx.save();  // Save canvas state
        
        ctx.globalAlpha = 0.4;  // Make glitch semi-transparent
        
        // Randomly choose pink or green
        ctx.fillStyle = Math.random() > 0.5 ? '#ff00ff' : '#00ff8c';
        
        // Draw a random rectangular glitch bar
        ctx.fillRect(
            Math.random() * canvas.width,      // Random X position
            Math.random() * canvas.height,     // Random Y position
            Math.random() * 150 + 100,         // Random width (100-250px)
            Math.random() * 6 + 3              // Random height (3-9px)
        );
        
        ctx.restore();  // Restore canvas state
    }
}, 100);  // Run this check every 100 milliseconds

// ============================================
// CONGRATULATIONS!
// 
// You've reached the end of the code!
// This program combines:
// - AI computer vision (MediaPipe)
// - Real-time graphics (Canvas 2D)
// - Gesture recognition
// - DUAL-HAND interactive music generation (Web Audio API)
// 
// To learn more:
// - Canvas API: https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API
// - MediaPipe: https://google.github.io/mediapipe/
// - Web Audio API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
// - JavaScript: https://javascript.info/
// - Music Theory: https://www.musictheory.net/
// ============================================
    