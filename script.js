// CONFIGURAÇÃO DO FIREBASE
const firebaseConfig = {
    apiKey: "AIzaSyAK0q1BPQxvrh8Kf6BfwfF0cA1PoDPdU2o",
    authDomain: "projetochat-d21b0.firebaseapp.com",
    projectId: "projetochat-d21b0",
    storageBucket: "projetochat-d21b0.firebasestorage.app",
    messagingSenderId: "335302392156",
    appId: "1:335302392156:web:369777fd66a0dff9072999"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// CONFIGURAÇÃO WEBRTC (Servidores STUN gratuitos do Google)
const rtcConfig = {
    iceServers: [{ urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }]
};

// ELEMENTOS DA TELA
const authScreen = document.getElementById('auth-screen');
const chatScreen = document.getElementById('chat-screen');
const authUsername = document.getElementById('auth-username');
const authPassword = document.getElementById('auth-password');
const strengthMeter = document.getElementById('strength-meter');
const strengthText = document.getElementById('strength-text');

const btnLogin = document.getElementById('btn-login');
const btnRegister = document.getElementById('btn-register');

const campoTexto = document.getElementById('message');
const btnEnviar = document.getElementById('send-btn');
const caixaMensagens = document.getElementById('chat-box');
const imageInput = document.getElementById('image-input');

const btnEmoji = document.getElementById('btn-emoji');
const emojiPicker = document.getElementById('emoji-picker');
const btnRecord = document.getElementById('btn-record');
const searchContact = document.getElementById('search-contact');
const contactsList = document.getElementById('contacts-list');

// ELEMENTOS DE CHAMADA
const btnCallVoice = document.getElementById('btn-call-voice');
const btnCallVideo = document.getElementById('btn-call-video');
const callModal = document.getElementById('call-modal');
const btnHangup = document.getElementById('btn-hangup');
const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');

let currentUser = "";
let mediaRecorder;
let audioChunks = [];
let peerConnection;
let localStream;

// ==========================================
// 1. AVALIAÇÃO DE SENHA E AUTENTICAÇÃO
// ==========================================
authPassword.addEventListener('input', () => {
    const pass = authPassword.value;
    let score = 0;
    if (pass.length > 5) score++;
    if (pass.length > 8) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    switch (score) {
        case 0: case 1: case 2:
            strengthMeter.style.width = '33%'; strengthMeter.style.background = '#ef4444';
            strengthText.innerText = 'Nível: Fraca'; break;
        case 3: case 4:
            strengthMeter.style.width = '66%'; strengthMeter.style.background = '#f59e0b';
            strengthText.innerText = 'Nível: Média'; break;
        case 5:
            strengthMeter.style.width = '100%'; strengthMeter.style.background = '#10b981';
            strengthText.innerText = 'Nível: Forte!'; break;
    }
});

function entrarNoChat(user) {
    currentUser = user;
    authScreen.classList.add('hidden');
    chatScreen.classList.remove('hidden');
    document.getElementById('current-user-display').innerText = `👤 ${currentUser}`;

    atualizarStatusOnline(true);
    iniciarEscutaMensagens();
    carregarContatos();

    // Evento de fechar/sair da página para definir como offline
    window.addEventListener('beforeunload', () => atualizarStatusOnline(false));
}

btnLogin.addEventListener('click', () => {
    const user = authUsername.value.trim();
    const pass = authPassword.value;
    if (!user || !pass) return alert('Preencha seu usuário e senha!');

    db.collection("usuarios").doc(user).get().then((doc) => {
        if (doc.exists && doc.data().senha === pass) {
            entrarNoChat(user);
        } else {
            alert('Usuário ou senha inválidos!');
        }
    });
});

btnRegister.addEventListener('click', () => {
    const user = authUsername.value.trim();
    const pass = authPassword.value;
    if (!user || !pass) return alert('Preencha usuário e senha para cadastrar!');

    const userRef = db.collection("usuarios").doc(user);
    userRef.get().then((doc) => {
        if (doc.exists) {
            alert('Usuário já existe!');
        } else {
            userRef.set({ nome: user, senha: pass, online: true, vistoPorUltimo: firebase.firestore.FieldValue.serverTimestamp() })
                .then(() => entrarNoChat(user));
        }
    });
});

// ==========================================
// 2. STATUS ONLINE E VISTO POR ÚLTIMO
// ==========================================
function atualizarStatusOnline(status) {
    if (!currentUser) return;
    db.collection("usuarios").doc(currentUser).update({
        online: status,
        vistoPorUltimo: firebase.firestore.FieldValue.serverTimestamp()
    });
}

function carregarContatos() {
    db.collection("usuarios").onSnapshot(snapshot => {
        contactsList.innerHTML = "";
        snapshot.forEach(doc => {
            const data = doc.data();
            if (data.nome !== currentUser) {
                const item = document.createElement('div');
                item.className = 'contact-item';

                const statusClass = data.online ? 'online' : 'offline';
                const statusTexto = data.online ? 'Online' : 'Offline';

                let horaVisto = "";
                if (data.vistoPorUltimo) {
                    const dataObj = data.vistoPorUltimo.toDate ? data.vistoPorUltimo.toDate() : new Date(data.vistoPorUltimo);
                    horaVisto = dataObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                }

                item.innerHTML = `
                    <div><span class="status-badge ${statusClass}"></span><strong>${data.nome}</strong></div>
                    <span class="last-seen">${data.online ? 'Online agora' : 'Visto por último às ' + horaVisto}</span>
                `;
                contactsList.appendChild(item);
            }
        });
    });
}

searchContact.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    document.querySelectorAll('.contact-item').forEach(item => {
        item.style.display = item.innerText.toLowerCase().includes(term) ? 'flex' : 'none';
    });
});

// ==========================================
// 3. EMOJIS, ÁUDIO E FOTOS
// ==========================================
btnEmoji.addEventListener('click', () => emojiPicker.classList.toggle('hidden'));
emojiPicker.addEventListener('click', (e) => {
    if (e.target.tagName === 'SPAN') {
        campoTexto.value += e.target.innerText;
        emojiPicker.classList.add('hidden');
    }
});

btnRecord.addEventListener('click', async () => {
    if (!navigator.mediaDevices) return alert('Navegador sem suporte a áudio.');
    if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        btnRecord.classList.remove('recording');
    } else {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
        mediaRecorder.onstop = () => {
            const reader = new FileReader();
            reader.readAsDataURL(new Blob(audioChunks, { type: 'audio/webm' }));
            reader.onloadend = () => enviarParaFirestore({ audio: reader.result });
        };
        mediaRecorder.start();
        btnRecord.classList.add('recording');
    }
});

imageInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = () => enviarParaFirestore({ imagem: reader.result });
        reader.readAsDataURL(file);
    }
});

// ==========================================
// 4. WEBRTC (CHAMADAS DE VOZ E VÍDEO)
// ==========================================
async function iniciarChamada(comVideo = true) {
    callModal.classList.remove('hidden');
    localStream = await navigator.mediaDevices.getUserMedia({ video: comVideo, audio: true });
    localVideo.srcObject = localStream;

    peerConnection = new RTCPeerConnection(rtcConfig);

    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));

    peerConnection.ontrack = event => {
        remoteVideo.srcObject = event.streams[0];
    };

    // Criar oferta de chamada no Firestore
    const callDoc = db.collection('calls').doc();
    const offerCandidates = callDoc.collection('offerCandidates');
    const answerCandidates = callDoc.collection('answerCandidates');

    peerConnection.onicecandidate = event => {
        event.candidate && offerCandidates.add(event.candidate.toJSON());
    };

    const offerDescription = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offerDescription);

    await callDoc.set({ offer: { type: offerDescription.type, sdp: offerDescription.sdp } });

    callDoc.onSnapshot(snapshot => {
        const data = snapshot.data();
        if (peerConnection && !peerConnection.currentRemoteDescription && data?.answer) {
            const answerDescription = new RTCSessionDescription(data.answer);
            peerConnection.setRemoteDescription(answerDescription);
        }
    });

    answerCandidates.onSnapshot(snapshot => {
        snapshot.docChanges().forEach(change => {
            if (change.type === 'added') {
                peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data()));
            }
        });
    });
}

btnCallVoice.addEventListener('click', () => iniciarChamada(false));
btnCallVideo.addEventListener('click', () => iniciarChamada(true));

btnHangup.addEventListener('click', () => {
    if (peerConnection) peerConnection.close();
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    callModal.classList.add('hidden');
});

// ==========================================
// 5. ENVIAR E EXIBIR MENSAGENS
// ==========================================
function enviarMensagem() {
    const texto = campoTexto.value.trim();
    if (!texto) return;
    enviarParaFirestore({ texto });
    campoTexto.value = '';
}

function enviarParaFirestore(conteudo) {
    db.collection("mensagens").add({
        autor: currentUser,
        ...conteudo,
        criadoEm: firebase.firestore.FieldValue.serverTimestamp()
    });
}

btnEnviar.addEventListener('click', enviarMensagem);
campoTexto.addEventListener('keypress', (e) => e.key === 'Enter' && enviarMensagem());

function iniciarEscutaMensagens() {
    db.collection("mensagens").orderBy("criadoEm", "asc").onSnapshot(snapshot => {
        caixaMensagens.innerHTML = '';
        snapshot.forEach(doc => {
            const msg = doc.data();
            const div = document.createElement('div');
            div.className = `msg ${msg.autor === currentUser ? 'my-msg' : ''}`;

            let HTML = `<small style="display:block;font-size:0.7em;font-weight:bold;">${msg.autor}</small>`;
            if (msg.texto) HTML += `<span>${msg.texto}</span>`;
            if (msg.imagem) HTML += `<img src="${msg.imagem}" class="msg-img" />`;
            if (msg.audio) HTML += `<audio src="${msg.audio}" controls></audio>`;

            div.innerHTML = HTML;
            caixaMensagens.appendChild(div);
        });
        caixaMensagens.scrollTop = caixaMensagens.scrollHeight;
    });
}