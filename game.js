// Bob end Bread - 2 Player Fighting Game
// Game Configuration
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game State
let gameState = 'menu';
let selectedMap = 0;
let particles = [];
let gameTimer = 90; // 90 segundos de partida
let timerInterval = null;
let gameLoopRunning = false; // Flag para evitar múltiplos loops
let endingAnimation = {
    active: false,
    frame: 0,
    maxFrames: 90, // 1.5 segundos de animação
    winner: null,
    loser: null,
    winMessage: '',
    fadeAlpha: 0,
    defeatAnimationPhase: 'knockback', // knockback -> explode -> victory
    defeatAnimationFrame: 0
};

// Physics Constants
const GRAVITY = 0.4;
const FRICTION = 0.85;
const JUMP_STRENGTH = 12;
const MOVE_SPEED = 4;
const ATTACK_COOLDOWN = 50; // Reduzido para combate mais radical!
const BLOCK_COOLDOWN = 100;
const PARRY_WINDOW = 10; // Frames para conseguir um parry perfeito
const PARRY_STUN_DURATION = 180; // 1 segundo de stun no atacante!
const PARRY_ACTIVATION_COOLDOWN = 30; // Cooldown para ATIVAR o parry (evita spam do botão)

// Maps Configuration
const maps = [
    {
        name: 'City Rooftop',
        background: '#1a1a2e',
        platforms: [
            { x: 0, y: 650, width: 1200, height: 50, color: '#16213e' }, // Ground
            { x: 200, y: 500, width: 300, height: 20, color: '#0f3460' },
            { x: 700, y: 500, width: 300, height: 20, color: '#0f3460' },
            { x: 450, y: 350, width: 300, height: 20, color: '#0f3460' }
        ],
        decorations: [
            { type: 'building', x: 50, y: 400, width: 80, height: 250 },
            { type: 'building', x: 1070, y: 350, width: 80, height: 300 }
        ]
    },
    {
        name: 'Forest Arena',
        background: '#1b4332',
        platforms: [
            { x: 0, y: 650, width: 1200, height: 50, color: '#2d6a4f' }, // Ground
            { x: 100, y: 520, width: 200, height: 20, color: '#40916c' },
            { x: 900, y: 520, width: 200, height: 20, color: '#40916c' },
            { x: 400, y: 400, width: 400, height: 20, color: '#40916c' },
            { x: 250, y: 300, width: 150, height: 20, color: '#52b788' },
            { x: 800, y: 300, width: 150, height: 20, color: '#52b788' }
        ],
        decorations: [
            { type: 'tree', x: 50, y: 480 },
            { type: 'tree', x: 1100, y: 480 },
            { type: 'tree', x: 600, y: 580 }
        ]
    },
    {
        name: 'Castle Ruins',
        background: '#370617',
        platforms: [
            { x: 0, y: 650, width: 1200, height: 50, color: '#6a040f' }, // Ground
            { x: 150, y: 550, width: 250, height: 20, color: '#9d0208' },
            { x: 800, y: 550, width: 250, height: 20, color: '#9d0208' },
            { x: 350, y: 450, width: 200, height: 20, color: '#d00000' },
            { x: 650, y: 450, width: 200, height: 20, color: '#d00000' },
            { x: 500, y: 300, width: 200, height: 20, color: '#dc2f02' }
        ],
        decorations: [
            { type: 'pillar', x: 100, y: 450, width: 40, height: 200 },
            { type: 'pillar', x: 1060, y: 450, width: 40, height: 200 }
        ]
    }
];

// Player Class
class Player {
    constructor(x, y, color, controls, name) {
        this.x = x;
        this.y = y;
        this.width = 40;
        this.height = 60;
        this.color = color;
        this.name = name;
        
        // Physics
        this.velocityX = 0;
        this.velocityY = 0;
        this.onGround = false;
        this.facingRight = true;
        
        // Combat
        this.health = 100;
        this.maxHealth = 100;
        this.isAttacking = false;
        this.isBlocking = false;
        this.attackCooldown = 0;
        this.blockCooldown = 0;
        this.hitStun = 0;
        this.blockTimer = 0; // Timer para detectar parry
        this.parryActivationCooldown = 0; // Cooldown para ATIVAR o parry (evita spam)
        this.inHitStun = false; // Flag para saber se está em hitstun de ataque normal
        this.lastHitBy = null; // Rastreia último ataque que acertou
        this.lastAttackId = 0; // ID único para cada ataque
        
        // Animation
        this.bounceOffset = 0;
        this.bounceSpeed = 0.1;
        
        // Controls
        this.controls = controls;
        this.keys = {};
    }
    
    update() {
        // Update cooldowns and stun
        if (this.attackCooldown > 0) this.attackCooldown--;
        if (this.blockCooldown > 0) this.blockCooldown--;
        if (this.blockTimer > 0) this.blockTimer--;
        if (this.parryActivationCooldown > 0) this.parryActivationCooldown--;
        if (this.hitStun > 0) {
            this.hitStun--;
        } else {
            this.inHitStun = false; // Reseta flag quando sai do hitstun
        }
        
        // Só permite inputs se não estiver stunado
        const canControl = this.hitStun === 0;
        
        // Horizontal movement
        if (canControl && this.keys[this.controls.left] && !this.isAttacking) {
            this.velocityX = -MOVE_SPEED;
            this.facingRight = false;
        } else if (canControl && this.keys[this.controls.right] && !this.isAttacking) {
            this.velocityX = MOVE_SPEED;
            this.facingRight = true;
        } else {
            this.velocityX *= FRICTION;
        }
        
        // Jump
        if (canControl && this.keys[this.controls.jump] && this.onGround && !this.isAttacking) {
            this.velocityY = -JUMP_STRENGTH;
            this.onGround = false;
        }
        
        // Attack
        if (canControl && this.keys[this.controls.attack] && this.attackCooldown === 0 && !this.isAttacking) {
            this.attack();
        }
        
        // Block - pode bloquear a qualquer momento (inclusive no ar), MAS não durante hitstun
        if (canControl && this.keys[this.controls.block] && !this.inHitStun) {
            if (!this.isBlocking && this.parryActivationCooldown === 0) {
                // Começou a bloquear AGORA - inicia janela de parry perfeito
                this.blockTimer = PARRY_WINDOW;
                this.parryActivationCooldown = PARRY_ACTIVATION_COOLDOWN;
            }
            this.isBlocking = true;
            this.velocityX *= 0.5;
        } else {
            this.isBlocking = false;
        }
        
        // Apply gravity
        this.velocityY += GRAVITY;
        
        // Update position
        this.x += this.velocityX;
        this.y += this.velocityY;
        
        // Collision with platforms
        this.onGround = false;
        const currentMap = maps[selectedMap];
        
        for (let platform of currentMap.platforms) {
            if (this.x + this.width > platform.x &&
                this.x < platform.x + platform.width &&
                this.y + this.height > platform.y &&
                this.y + this.height < platform.y + platform.height &&
                this.velocityY >= 0) {
                
                this.y = platform.y - this.height;
                this.velocityY = 0;
                this.onGround = true;
            }
        }
        
        // Boundary collision
        if (this.x < 0) this.x = 0;
        if (this.x + this.width > canvas.width) this.x = canvas.width - this.width;
        if (this.y > canvas.height) {
            this.y = 0;
            this.health -= 10;
        }
        
        // Update bounce animation
        this.bounceOffset = Math.sin(Date.now() * this.bounceSpeed) * 2;
    }
    
    attack() {
        this.isAttacking = true;
        this.attackCooldown = ATTACK_COOLDOWN;
        this.lastAttackId = Date.now(); // ID único baseado no timestamp
        
        setTimeout(() => {
            this.isAttacking = false;
        }, 200);
        
        // Create attack particles
        createAttackParticles(
            this.x + (this.facingRight ? this.width : 0),
            this.y + this.height / 2,
            this.facingRight,
            this.color
        );
    }
    
    takeDamage(damage, attacker) {
        // Se o defensor está em parry stun (não pode bloquear), recebe dano dobrado
        if (this.hitStun > 0 && !this.inHitStun) {
            damage = 20; // Dano dobrado durante parry stun
        }
        
        if (this.isBlocking && !this.inHitStun) {
            // Verifica se é um PARRY perfeito (primeiros frames do bloqueio)
            if (this.blockTimer > 0) {
                // PARRY PERFEITO! Anula TODO o dano, cancela o ataque e stuna por 2s
                attacker.hitStun = PARRY_STUN_DURATION;
                attacker.isAttacking = false; // Cancela o ataque do oponente
                attacker.attackCooldown = ATTACK_COOLDOWN; // Reseta cooldown de ataque
                attacker.inHitStun = false; // Stun do parry NÃO é inHitStun (pode receber dano)
                this.isBlocking = true; // Mantém bloqueando
                this.blockTimer = 0; // Reseta timer do parry
                
                // Efeito visual de parry épico
                createParryParticles(this.x + this.width / 2, this.y + this.height / 2);
                
                // Empurra o atacante para trás com força
                const direction = attacker.facingRight ? -1 : 1;
                attacker.velocityX = direction * 6;
                attacker.velocityY = -5;
                
                return; // Não toma NENHUM dano!
            }
            
            // Bloqueio normal (reduz 70% do dano)
            damage *= 0.3;
            
            // Block particles
            createBlockParticles(this.x + this.width / 2, this.y + this.height / 2);
        } else {
            this.hitStun = 10;
            this.inHitStun = true; // Marca que está em hitstun de ataque normal
            
            // Hit particles
            createHitParticles(this.x + this.width / 2, this.y + this.height / 2, this.color);
        }
        
        this.health -= damage;
        if (this.health < 0) this.health = 0;
        
        // Knockback
        const direction = attacker.facingRight ? 1 : -1;
        this.velocityX = direction * 4;
        this.velocityY = -2.5;
    }
    
    draw() {
        ctx.save();
        
        // Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.beginPath();
        ctx.ellipse(this.x + this.width / 2, this.y + this.height + 5, this.width / 2, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Player body
        const drawY = this.y + (this.onGround ? this.bounceOffset : 0);
        
        // Glow effect quando está atacando
        if (this.isAttacking) {
            ctx.shadowBlur = 20;
            ctx.shadowColor = this.color;
        }
        
        // Blocking effect
        if (this.isBlocking) {
            // Efeito especial se estiver na janela de parry
            if (this.blockTimer > 0) {
                ctx.shadowBlur = 25;
                ctx.shadowColor = '#FFD700';
                ctx.fillStyle = 'rgba(255, 215, 0, 0.7)'; // Dourado para parry
                ctx.fillRect(this.x - 8, drawY - 8, this.width + 16, this.height + 16);
                
                // Animação de brilho pulsante
                const pulse = Math.sin(Date.now() * 0.01) * 0.3 + 0.7;
                ctx.fillStyle = `rgba(255, 215, 0, ${pulse * 0.3})`;
                ctx.fillRect(this.x - 12, drawY - 12, this.width + 24, this.height + 24);
            } else {
                ctx.shadowBlur = 15;
                ctx.shadowColor = '#ffffff';
                ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                ctx.fillRect(this.x - 5, drawY - 5, this.width + 10, this.height + 10);
            }
        }
        
        // Hit stun effect
        if (this.hitStun > 0 && this.hitStun % 4 < 2) {
            ctx.globalAlpha = 0.5;
        }
        
        // Main body com gradiente
        const gradient = ctx.createLinearGradient(this.x, drawY, this.x, drawY + this.height);
        gradient.addColorStop(0, this.color);
        gradient.addColorStop(1, this.adjustColorBrightness(this.color, -30));
        ctx.fillStyle = gradient;
        
        // Borda do personagem
        ctx.strokeStyle = this.adjustColorBrightness(this.color, -50);
        ctx.lineWidth = 3;
        ctx.strokeRect(this.x, drawY, this.width, this.height);
        ctx.fillRect(this.x, drawY, this.width, this.height);
        
        // Reset shadow
        ctx.shadowBlur = 0;
        
        // Face - olhos mais expressivos
        ctx.fillStyle = '#fff';
        const faceX = this.facingRight ? this.x + 25 : this.x + 8;
        ctx.fillRect(faceX, drawY + 15, 8, 10); // Eye
        
        // Pupila
        ctx.fillStyle = '#000';
        const pupilOffset = this.velocityX > 0 ? 3 : this.velocityX < 0 ? -3 : 0;
        ctx.fillRect(faceX + 2 + pupilOffset, drawY + 18, 4, 5);
        
        // Mouth - expressão baseada no estado
        ctx.fillStyle = '#000';
        if (this.isAttacking) {
            // Boca agressiva
            ctx.fillRect(faceX - 5, drawY + 28, 20, 5);
        } else if (this.hitStun > 0) {
            // Boca de dor
            ctx.beginPath();
            ctx.arc(faceX + 5, drawY + 32, 6, 0, Math.PI);
            ctx.fill();
        } else {
            // Boca normal
            ctx.fillRect(faceX - 5, drawY + 28, 18, 4);
        }
        
        // Attack effect com trail
        if (this.isAttacking) {
            const attackX = this.facingRight ? this.x + this.width : this.x - 30;
            
            // Glow externo
            ctx.shadowBlur = 25;
            ctx.shadowColor = '#ffff00';
            
            // Gradiente do ataque
            const attackGradient = ctx.createRadialGradient(
                attackX + 15, drawY + 30, 0,
                attackX + 15, drawY + 30, 25
            );
            attackGradient.addColorStop(0, 'rgba(255, 255, 0, 0.9)');
            attackGradient.addColorStop(0.5, 'rgba(255, 200, 0, 0.6)');
            attackGradient.addColorStop(1, 'rgba(255, 150, 0, 0.0)');
            ctx.fillStyle = attackGradient;
            ctx.fillRect(attackX, drawY + 20, 30, 20);
            
            // Estrelas de impacto
            for (let i = 0; i < 3; i++) {
                this.drawStar(
                    attackX + 15 + Math.random() * 20,
                    drawY + 25 + Math.random() * 15,
                    3, 5, 3
                );
            }
            
            ctx.shadowBlur = 0;
        }
        
        // Indicador de vida baixa (vaporzinho)
        if (this.health < 30 && Math.random() < 0.1) {
            particles.push(new Particle(
                this.x + Math.random() * this.width,
                drawY,
                (Math.random() - 0.5) * 0.25,
                -Math.random() * 1,
                'rgb(200, 50, 50)',
                30
            ));
        }
        
        // Indicador de cooldown de ativação do parry
        if (this.parryActivationCooldown > 0) {
            const cooldownPercent = this.parryActivationCooldown / PARRY_ACTIVATION_COOLDOWN;
            const barWidth = this.width;
            const barHeight = 4;
            
            // Barra de fundo
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            ctx.fillRect(this.x, drawY - 12, barWidth, barHeight);
            
            // Barra de progresso (vermelha enquanto em cooldown)
            ctx.fillStyle = 'rgba(255, 100, 100, 0.8)';
            ctx.fillRect(this.x, drawY - 12, barWidth * cooldownPercent, barHeight);
        }
        
        ctx.restore();
    }
    
    // Função auxiliar para ajustar brilho da cor
    adjustColorBrightness(col, amt) {
        let usePound = false;
        if (col[0] === "#") {
            col = col.slice(1);
            usePound = true;
        }
        
        const num = parseInt(col, 16);
        let r = (num >> 16) + amt;
        let b = ((num >> 8) & 0x00FF) + amt;
        let g = (num & 0x0000FF) + amt;
        
        r = Math.max(Math.min(255, r), 0);
        b = Math.max(Math.min(255, b), 0);
        g = Math.max(Math.min(255, g), 0);
        
        return (usePound ? "#" : "") + (g | (b << 8) | (r << 16)).toString(16).padStart(6, '0');
    }
    
    // Função para desenhar estrela
    drawStar(cx, cy, spikes, outerRadius, innerRadius) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        let rot = Math.PI / 2 * 3;
        let x = cx;
        let y = cy;
        const step = Math.PI / spikes;
        
        ctx.moveTo(cx, cy - outerRadius);
        for (let i = 0; i < spikes; i++) {
            x = cx + Math.cos(rot) * outerRadius;
            y = cy + Math.sin(rot) * outerRadius;
            ctx.lineTo(x, y);
            rot += step;
            
            x = cx + Math.cos(rot) * innerRadius;
            y = cy + Math.sin(rot) * innerRadius;
            ctx.lineTo(x, y);
            rot += step;
        }
        ctx.lineTo(cx, cy - outerRadius);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
}

// Particle System
class Particle {
    constructor(x, y, vx, vy, color, life) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color;
        this.life = life;
        this.maxLife = life;
        this.size = Math.random() * 4 + 2;
        this.rotation = Math.random() * Math.PI * 2;
        this.rotationSpeed = (Math.random() - 0.5) * 0.2;
    }
    
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vy += 0.15; // Gravity
        this.vx *= 0.98; // Air resistance
        this.rotation += this.rotationSpeed;
        this.life--;
    }
    
    draw() {
        const alpha = this.life / this.maxLife;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        
        // Glow effect
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        
        ctx.fillStyle = this.color.replace(')', `, ${alpha})`).replace('rgb', 'rgba');
        ctx.beginPath();
        ctx.arc(0, 0, this.size, 0, Math.PI * 2);
        ctx.fill();
        
        // Inner bright spot
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.5})`;
        ctx.beginPath();
        ctx.arc(0, 0, this.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.restore();
    }
    
    isDead() {
        return this.life <= 0;
    }
}

function createAttackParticles(x, y, facingRight, color) {
    for (let i = 0; i < 8; i++) {
        const angle = facingRight ? Math.random() * Math.PI / 2 - Math.PI / 4 : Math.random() * Math.PI / 2 + Math.PI * 3 / 4;
        const speed = Math.random() * 1.5 + 1;
        particles.push(new Particle(
            x, y,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed,
            color,
            20
        ));
    }
}

function createHitParticles(x, y, color) {
    for (let i = 0; i < 15; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 2 + 1;
        particles.push(new Particle(
            x, y,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed,
            '#ff0000',
            30
        ));
    }
}

function createBlockParticles(x, y) {
    for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 1.5 + 0.5;
        particles.push(new Particle(
            x, y,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed,
            '#ffffff',
            25
        ));
    }
}

function createParryParticles(x, y) {
    // Efeito especial de parry com partículas douradas
    for (let i = 0; i < 25; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 3 + 1.5;
        particles.push(new Particle(
            x, y,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed,
            '#FFD700', // Dourado
            40
        ));
    }
}

// Players
let player1, player2;

function initPlayers() {
    player1 = new Player(200, 300, '#3498db', {
        left: 'a',
        right: 'd',
        jump: 'w',
        attack: 'j',
        block: 'k'
    }, 'Bob');
    
    player2 = new Player(900, 300, '#e74c3c', {
        left: 'ArrowLeft',
        right: 'ArrowRight',
        jump: 'ArrowUp',
        attack: '1',
        block: '2'
    }, 'Bread');
}

// Draw Functions
function drawMap() {
    const currentMap = maps[selectedMap];
    
    // Background com gradiente mais rico
    const bgGradient = ctx.createRadialGradient(
        canvas.width / 2, canvas.height / 2, 0,
        canvas.width / 2, canvas.height / 2, canvas.width
    );
    bgGradient.addColorStop(0, currentMap.background);
    bgGradient.addColorStop(1, adjustBrightness(currentMap.background, -30));
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Grid pattern animado
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    const offset = (Date.now() * 0.02) % 50;
    for (let i = -50; i < canvas.width + 50; i += 50) {
        ctx.beginPath();
        ctx.moveTo(i + offset, 0);
        ctx.lineTo(i + offset, canvas.height);
        ctx.stroke();
    }
    for (let i = -50; i < canvas.height + 50; i += 50) {
        ctx.beginPath();
        ctx.moveTo(0, i + offset);
        ctx.lineTo(canvas.width, i + offset);
        ctx.stroke();
    }
    
    // Decorations com mais detalhes
    for (let deco of currentMap.decorations) {
        if (deco.type === 'building') {
            // Sombra do prédio
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            ctx.fillRect(deco.x + 5, deco.y + 5, deco.width, deco.height);
            
            // Prédio
            const buildGrad = ctx.createLinearGradient(deco.x, 0, deco.x + deco.width, 0);
            buildGrad.addColorStop(0, 'rgba(30, 30, 40, 0.8)');
            buildGrad.addColorStop(0.5, 'rgba(20, 20, 30, 0.9)');
            buildGrad.addColorStop(1, 'rgba(10, 10, 20, 0.8)');
            ctx.fillStyle = buildGrad;
            ctx.fillRect(deco.x, deco.y, deco.width, deco.height);
            
            // Borda do prédio
            ctx.strokeStyle = 'rgba(100, 100, 120, 0.5)';
            ctx.lineWidth = 2;
            ctx.strokeRect(deco.x, deco.y, deco.width, deco.height);
            
            // Windows com brilho
            for (let i = 0; i < 5; i++) {
                for (let j = 0; j < 3; j++) {
                    const lit = Math.random() > 0.3;
                    ctx.fillStyle = lit ? 'rgba(255, 255, 200, 0.8)' : 'rgba(100, 100, 120, 0.3)';
                    if (lit) {
                        ctx.shadowBlur = 10;
                        ctx.shadowColor = '#ffff99';
                    }
                    ctx.fillRect(
                        deco.x + 10 + j * 20,
                        deco.y + 20 + i * 40,
                        10, 15
                    );
                    ctx.shadowBlur = 0;
                }
            }
        } else if (deco.type === 'tree') {
            // Sombra da árvore
            ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
            ctx.beginPath();
            ctx.ellipse(deco.x + 10, deco.y + 80, 15, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            
            // Trunk com textura
            const trunkGrad = ctx.createLinearGradient(deco.x, 0, deco.x + 20, 0);
            trunkGrad.addColorStop(0, '#8d6e63');
            trunkGrad.addColorStop(0.5, '#6d4c41');
            trunkGrad.addColorStop(1, '#5d4037');
            ctx.fillStyle = trunkGrad;
            ctx.fillRect(deco.x, deco.y, 20, 80);
            
            // Leaves com múltiplas camadas
            const leafGrad = ctx.createRadialGradient(deco.x + 10, deco.y, 0, deco.x + 10, deco.y, 35);
            leafGrad.addColorStop(0, '#66bb6a');
            leafGrad.addColorStop(0.7, '#43a047');
            leafGrad.addColorStop(1, '#2e7d32');
            ctx.fillStyle = leafGrad;
            ctx.beginPath();
            ctx.arc(deco.x + 10, deco.y, 30, 0, Math.PI * 2);
            ctx.fill();
            
            // Highlight nas folhas
            ctx.fillStyle = 'rgba(200, 255, 200, 0.3)';
            ctx.beginPath();
            ctx.arc(deco.x + 5, deco.y - 5, 12, 0, Math.PI * 2);
            ctx.fill();
        } else if (deco.type === 'pillar') {
            // Sombra do pilar
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.fillRect(deco.x + 3, deco.y + 3, deco.width, deco.height);
            
            // Pilar com gradiente
            const pillarGrad = ctx.createLinearGradient(deco.x, 0, deco.x + deco.width, 0);
            pillarGrad.addColorStop(0, 'rgba(120, 120, 130, 0.7)');
            pillarGrad.addColorStop(0.5, 'rgba(100, 100, 110, 0.8)');
            pillarGrad.addColorStop(1, 'rgba(80, 80, 90, 0.7)');
            ctx.fillStyle = pillarGrad;
            ctx.fillRect(deco.x, deco.y, deco.width, deco.height);
            
            // Detalhes do pilar
            ctx.strokeStyle = 'rgba(150, 150, 160, 0.5)';
            ctx.lineWidth = 1;
            for (let i = 0; i < 4; i++) {
                ctx.beginPath();
                ctx.moveTo(deco.x, deco.y + i * 50);
                ctx.lineTo(deco.x + deco.width, deco.y + i * 50);
                ctx.stroke();
            }
            
            // Cracks mais detalhadas
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(deco.x + 10, deco.y + 50);
            ctx.lineTo(deco.x + 30, deco.y + 80);
            ctx.lineTo(deco.x + 25, deco.y + 120);
            ctx.stroke();
        }
    }
    
    // Platforms com mais profundidade
    for (let platform of currentMap.platforms) {
        // Platform shadow com blur
        ctx.shadowBlur = 15;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.fillRect(platform.x + 3, platform.y + 3, platform.width, platform.height);
        ctx.shadowBlur = 0;
        
        // Platform com gradiente
        const platGrad = ctx.createLinearGradient(platform.x, platform.y, platform.x, platform.y + platform.height);
        platGrad.addColorStop(0, adjustBrightness(platform.color, 30));
        platGrad.addColorStop(0.5, platform.color);
        platGrad.addColorStop(1, adjustBrightness(platform.color, -20));
        ctx.fillStyle = platGrad;
        ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
        
        // Platform highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(platform.x, platform.y, platform.width, platform.height / 3);
        
        // Borda da plataforma
        ctx.strokeStyle = adjustBrightness(platform.color, -40);
        ctx.lineWidth = 2;
        ctx.strokeRect(platform.x, platform.y, platform.width, platform.height);
    }
}

// Função auxiliar para ajustar brilho (global)
function adjustBrightness(col, amt) {
    let usePound = false;
    if (col[0] === "#") {
        col = col.slice(1);
        usePound = true;
    }
    
    const num = parseInt(col, 16);
    let r = (num >> 16) + amt;
    let b = ((num >> 8) & 0x00FF) + amt;
    let g = (num & 0x0000FF) + amt;
    
    r = Math.max(Math.min(255, r), 0);
    b = Math.max(Math.min(255, b), 0);
    g = Math.max(Math.min(255, g), 0);
    
    return (usePound ? "#" : "") + (g | (b << 8) | (r << 16)).toString(16).padStart(6, '0');
}

function drawHUD() {
    // Player 1 HUD (Left) - Design moderno
    const p1Gradient = ctx.createLinearGradient(20, 20, 20, 100);
    p1Gradient.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    p1Gradient.addColorStop(1, 'rgba(20, 30, 50, 0.85)');
    ctx.fillStyle = p1Gradient;
    ctx.fillRect(20, 20, 350, 80);
    
    // Borda brilhante
    ctx.strokeStyle = player1.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 350, 80);
    
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 24px Arial';
    ctx.fillText(player1.name, 30, 50);
    
    // Health bar background com profundidade
    ctx.fillStyle = '#222';
    ctx.fillRect(30, 60, 300, 30);
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 60, 300, 30);
    
    // Health bar com gradiente
    const health1Percent = player1.health / player1.maxHealth;
    const healthGradient1 = ctx.createLinearGradient(30, 60, 30, 90);
    if (health1Percent > 0.5) {
        healthGradient1.addColorStop(0, '#66ff66');
        healthGradient1.addColorStop(1, '#2ecc71');
    } else if (health1Percent > 0.25) {
        healthGradient1.addColorStop(0, '#ffcc00');
        healthGradient1.addColorStop(1, '#ff9800');
    } else {
        healthGradient1.addColorStop(0, '#ff6666');
        healthGradient1.addColorStop(1, '#e74c3c');
    }
    ctx.fillStyle = healthGradient1;
    ctx.fillRect(30, 60, 300 * health1Percent, 30);
    
    // Brilho na barra de vida
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(30, 60, 300 * health1Percent, 12);
    
    // Health text com sombra
    ctx.shadowBlur = 5;
    ctx.shadowColor = '#000';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial';
    ctx.fillText(`${Math.ceil(player1.health)}%`, 155, 82);
    ctx.shadowBlur = 0;
    
    // Player 2 HUD (Right) - Design moderno
    const p2Gradient = ctx.createLinearGradient(830, 20, 830, 100);
    p2Gradient.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    p2Gradient.addColorStop(1, 'rgba(50, 20, 30, 0.85)');
    ctx.fillStyle = p2Gradient;
    ctx.fillRect(830, 20, 350, 80);
    
    // Borda brilhante
    ctx.strokeStyle = player2.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(830, 20, 350, 80);
    
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 24px Arial';
    ctx.textAlign = 'right';
    ctx.fillText(player2.name, 1170, 50);
    
    // Health bar background
    ctx.fillStyle = '#222';
    ctx.fillRect(870, 60, 300, 30);
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 2;
    ctx.strokeRect(870, 60, 300, 30);
    
    // Health bar com gradiente
    const health2Percent = player2.health / player2.maxHealth;
    const healthGradient2 = ctx.createLinearGradient(870, 60, 870, 90);
    if (health2Percent > 0.5) {
        healthGradient2.addColorStop(0, '#66ff66');
        healthGradient2.addColorStop(1, '#2ecc71');
    } else if (health2Percent > 0.25) {
        healthGradient2.addColorStop(0, '#ffcc00');
        healthGradient2.addColorStop(1, '#ff9800');
    } else {
        healthGradient2.addColorStop(0, '#ff6666');
        healthGradient2.addColorStop(1, '#e74c3c');
    }
    ctx.fillStyle = healthGradient2;
    const health2Width = 300 * health2Percent;
    ctx.fillRect(870 + (300 - health2Width), 60, health2Width, 30);
    
    // Brilho na barra de vida
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(870 + (300 - health2Width), 60, health2Width, 12);
    
    // Health text com sombra
    ctx.shadowBlur = 5;
    ctx.shadowColor = '#000';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial';
    ctx.fillText(`${Math.ceil(player2.health)}%`, 1015, 82);
    ctx.shadowBlur = 0;
    
    ctx.textAlign = 'left';
    
    // Timer no centro superior - Design épico
    const timerGradient = ctx.createLinearGradient(canvas.width / 2 - 80, 20, canvas.width / 2 - 80, 70);
    timerGradient.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
    timerGradient.addColorStop(1, 'rgba(40, 0, 60, 0.9)');
    ctx.fillStyle = timerGradient;
    ctx.fillRect(canvas.width / 2 - 80, 20, 160, 50);
    
    // Borda do timer com efeito
    if (gameTimer <= 10) {
        ctx.strokeStyle = '#ff0000';
        ctx.lineWidth = 3 + Math.sin(Date.now() * 0.01) * 2;
        ctx.shadowBlur = 20;
        ctx.shadowColor = '#ff0000';
    } else {
        ctx.strokeStyle = '#4CAF50';
        ctx.lineWidth = 3;
    }
    ctx.strokeRect(canvas.width / 2 - 80, 20, 160, 50);
    ctx.shadowBlur = 0;
    
    // Timer text com efeito
    ctx.shadowBlur = 15;
    ctx.shadowColor = gameTimer <= 10 ? '#ff0000' : '#4CAF50';
    ctx.fillStyle = gameTimer <= 10 ? '#ff3333' : '#fff';
    ctx.font = 'bold 36px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(gameTimer, canvas.width / 2, 58);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';
    
    // Map name com design melhorado
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(canvas.width / 2 - 150, 80, 300, 35);
    
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(canvas.width / 2 - 150, 80, 300, 35);
    
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(maps[selectedMap].name, canvas.width / 2, 104);
    
    // Dica de voltar ao menu com ícone
    ctx.font = '14px Arial';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillText('⌨ ESC = Menu', canvas.width / 2, 125);
    ctx.textAlign = 'left';
}

function checkCombat() {
    // Player 1 attacks Player 2
    if (player1.isAttacking) {
        const attackRange = 50;
        const attackX = player1.facingRight ? player1.x + player1.width : player1.x - attackRange;
        
        if (player2.x < attackX + attackRange &&
            player2.x + player2.width > attackX &&
            Math.abs(player1.y - player2.y) < 60) {
            
            // Só aplica dano se for um ataque novo (evita múltiplos hits do mesmo ataque)
            if (player2.lastHitBy !== player1.lastAttackId) {
                player2.takeDamage(10, player1);
                player2.lastHitBy = player1.lastAttackId;
            }
        }
    }
    
    // Player 2 attacks Player 1
    if (player2.isAttacking) {
        const attackRange = 50;
        const attackX = player2.facingRight ? player2.x + player2.width : player2.x - attackRange;
        
        if (player1.x < attackX + attackRange &&
            player1.x + player1.width > attackX &&
            Math.abs(player2.y - player1.y) < 60) {
            
            // Só aplica dano se for um ataque novo (evita múltiplos hits do mesmo ataque)
            if (player1.lastHitBy !== player2.lastAttackId) {
                player1.takeDamage(10, player2);
                player1.lastHitBy = player2.lastAttackId;
            }
        }
    }
}

function checkGameOver() {
    if (player1.health <= 0 || player2.health <= 0 || gameTimer <= 0) {
        // Só inicia a animação uma vez
        if (!endingAnimation.active) {
            let winner;
            let loser;
            let winMessage;
            
            if (gameTimer <= 0) {
                // Tempo acabou - vence quem tem mais vida
                if (player1.health > player2.health) {
                    winner = player1;
                    loser = player2;
                    winMessage = `${player1.name} VENCEU POR TEMPO!`;
                } else if (player2.health > player1.health) {
                    winner = player2;
                    loser = player1;
                    winMessage = `${player2.name} VENCEU POR TEMPO!`;
                } else {
                    winMessage = 'EMPATE!';
                    loser = null; // Empate não tem perdedor
                }
            } else {
                winner = player1.health > 0 ? player1 : player2;
                loser = player1.health <= 0 ? player1 : player2;
                winMessage = `${winner.name} VENCEU!`;
            }
            
            // Para o timer
            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            }
            
            // Inicia a animação de derrota
            endingAnimation.active = true;
            endingAnimation.frame = 0;
            endingAnimation.defeatAnimationFrame = 0;
            endingAnimation.defeatAnimationPhase = 'knockback';
            endingAnimation.winner = winner;
            endingAnimation.loser = loser;
            endingAnimation.winMessage = winMessage;
            endingAnimation.fadeAlpha = 0;
            
            // Aplica knockback gigante no perdedor
            if (loser) {
                const direction = loser.x < canvas.width / 2 ? 1 : -1;
                loser.velocityX = direction * 35; // Aumentado de 20 para 35
                loser.velocityY = -20; // Aumentado de -15 para -20
            }
            
            gameState = 'ending';
        }
    }
}

// Ending Animation
function drawEndingAnimation() {
    endingAnimation.frame++;
    endingAnimation.defeatAnimationFrame++;
    
    const loser = endingAnimation.loser;
    
    // Fase 1: Knockback - Perdedor é arremessado e quica nas paredes (60 frames / 1 segundo)
    if (endingAnimation.defeatAnimationPhase === 'knockback') {
        if (loser) {
            // Aplica física no perdedor
            loser.velocityY += GRAVITY * 2; // Gravidade ainda maior para movimento mais rápido
            loser.x += loser.velocityX;
            loser.y += loser.velocityY;
            
            // Quica nas paredes - mantém mais energia
            if (loser.x < 0 || loser.x + loser.width > canvas.width) {
                loser.velocityX *= -0.9; // Aumentado de 0.8 para 0.9 - quica mais
                loser.x = loser.x < 0 ? 0 : canvas.width - loser.width;
                
                // Mais partículas ao bater na parede
                for (let i = 0; i < 10; i++) {
                    particles.push(new Particle(
                        loser.x + loser.width / 2,
                        loser.y + loser.height / 2,
                        (Math.random() - 0.5) * 5,
                        (Math.random() - 0.5) * 5,
                        loser.color,
                        30
                    ));
                }
            }
            
            // Quica no chão - mantém mais energia
            if (loser.y + loser.height > canvas.height - 50) {
                loser.y = canvas.height - 50 - loser.height;
                loser.velocityY *= -0.75; // Aumentado de 0.6 para 0.75 - quica mais alto
                loser.velocityX *= 0.9; // Menos atrito horizontal
                
                // Mais partículas ao bater no chão
                for (let i = 0; i < 10; i++) {
                    particles.push(new Particle(
                        loser.x + loser.width / 2,
                        loser.y + loser.height,
                        (Math.random() - 0.5) * 5,
                        -Math.random() * 3,
                        loser.color,
                        30
                    ));
                }
            }
            
            // Trail de partículas mais frequente durante o voo
            if (endingAnimation.defeatAnimationFrame % 2 === 0) {
                particles.push(new Particle(
                    loser.x + loser.width / 2,
                    loser.y + loser.height / 2,
                    (Math.random() - 0.5) * 3,
                    (Math.random() - 0.5) * 3,
                    loser.color,
                    40
                ));
            }
        }
        
        // Aumentado para 120 frames (2 segundos) ou velocidade muito baixa
        if (endingAnimation.defeatAnimationFrame > 120 || 
            (loser && Math.abs(loser.velocityX) < 0.5 && Math.abs(loser.velocityY) < 0.5)) {
            endingAnimation.defeatAnimationPhase = 'explode';
            endingAnimation.defeatAnimationFrame = 0;
        }
    }
    
    // Fase 2: Explosão (30 frames / 0.5 segundos)
    else if (endingAnimation.defeatAnimationPhase === 'explode') {
        if (loser && endingAnimation.defeatAnimationFrame === 1) {
            // EXPLOSÃO MASSIVA - Partículas da cor do personagem
            for (let i = 0; i < 150; i++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 15 + 5;
                particles.push(new Particle(
                    loser.x + loser.width / 2,
                    loser.y + loser.height / 2,
                    Math.cos(angle) * speed,
                    Math.sin(angle) * speed,
                    loser.color,
                    80
                ));
            }
            
            // Partículas brancas (flash central)
            for (let i = 0; i < 80; i++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 18 + 8;
                particles.push(new Particle(
                    loser.x + loser.width / 2,
                    loser.y + loser.height / 2,
                    Math.cos(angle) * speed,
                    Math.sin(angle) * speed,
                    '#ffffff',
                    60
                ));
            }
            
            // Partículas amarelas/douradas (fogo)
            for (let i = 0; i < 60; i++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 12 + 4;
                const colors = ['#FFD700', '#FFA500', '#FF8C00', '#FF6347'];
                particles.push(new Particle(
                    loser.x + loser.width / 2,
                    loser.y + loser.height / 2,
                    Math.cos(angle) * speed,
                    Math.sin(angle) * speed,
                    colors[Math.floor(Math.random() * colors.length)],
                    70
                ));
            }
            
            // Ondas de choque (círculos expandindo)
            for (let i = 0; i < 30; i++) {
                const angle = (Math.PI * 2 / 30) * i;
                const speed = 20;
                particles.push(new Particle(
                    loser.x + loser.width / 2,
                    loser.y + loser.height / 2,
                    Math.cos(angle) * speed,
                    Math.sin(angle) * speed,
                    '#ff0000',
                    40
                ));
            }
        }
        
        // Flash branco MASSIVO da explosão
        if (endingAnimation.defeatAnimationFrame < 8) {
            const flashAlpha = (8 - endingAnimation.defeatAnimationFrame) / 8;
            ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha * 0.9})`;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        
        // Efeito de shake/tremor da câmera
        if (endingAnimation.defeatAnimationFrame < 10) {
            const shakeIntensity = (10 - endingAnimation.defeatAnimationFrame) * 2;
            ctx.save();
            ctx.translate(
                (Math.random() - 0.5) * shakeIntensity,
                (Math.random() - 0.5) * shakeIntensity
            );
        }
        
        // Círculos de onda de choque expandindo
        if (endingAnimation.defeatAnimationFrame < 20 && loser) {
            const radius = endingAnimation.defeatAnimationFrame * 30;
            const alpha = 1 - (endingAnimation.defeatAnimationFrame / 20);
            
            ctx.strokeStyle = `rgba(255, 100, 100, ${alpha * 0.8})`;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(loser.x + loser.width / 2, loser.y + loser.height / 2, radius, 0, Math.PI * 2);
            ctx.stroke();
            
            ctx.strokeStyle = `rgba(255, 200, 0, ${alpha * 0.6})`;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(loser.x + loser.width / 2, loser.y + loser.height / 2, radius * 0.7, 0, Math.PI * 2);
            ctx.stroke();
        }
        
        if (endingAnimation.defeatAnimationFrame < 10) {
            ctx.restore();
        }
        
        // Após a explosão, vai para a fase de vitória
        if (endingAnimation.defeatAnimationFrame > 30) {
            endingAnimation.defeatAnimationPhase = 'victory';
            endingAnimation.defeatAnimationFrame = 0;
        }
    }
    
    // Fase 3: Vitória - Fade in e texto (90 frames / 1.5 segundos)
    else if (endingAnimation.defeatAnimationPhase === 'victory') {
        // Fade in do overlay escuro
        if (endingAnimation.defeatAnimationFrame < 60) {
            endingAnimation.fadeAlpha = endingAnimation.defeatAnimationFrame / 60;
        } else {
            endingAnimation.fadeAlpha = 1;
        }
        
        // Desenha overlay semi-transparente
        ctx.fillStyle = `rgba(0, 0, 0, ${endingAnimation.fadeAlpha * 0.7})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // Texto do vencedor
        if (endingAnimation.defeatAnimationFrame > 20) {
            const textAlpha = Math.min((endingAnimation.defeatAnimationFrame - 20) / 30, 1);
            
            ctx.save();
            ctx.globalAlpha = textAlpha;
            ctx.fillStyle = '#FFD700';
            ctx.font = 'bold 64px Arial';
            ctx.textAlign = 'center';
            ctx.shadowBlur = 20;
            ctx.shadowColor = '#FFD700';
            
            // Efeito de escala pulsante
            const scale = 1 + Math.sin(endingAnimation.defeatAnimationFrame * 0.1) * 0.05;
            ctx.save();
            ctx.translate(canvas.width / 2, canvas.height / 2 - 50);
            ctx.scale(scale, scale);
            ctx.fillText(endingAnimation.winMessage, 0, 0);
            ctx.restore();
            
            ctx.shadowBlur = 0;
            ctx.restore();
        }
        
        // Confetes de vitória
        if (endingAnimation.defeatAnimationFrame > 30 && endingAnimation.defeatAnimationFrame % 3 === 0) {
            for (let i = 0; i < 2; i++) {
                const x = Math.random() * canvas.width;
                const colors = ['#FFD700', '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A'];
                particles.push(new Particle(
                    x, -10,
                    (Math.random() - 0.5) * 1,
                    Math.random() * 2 + 1,
                    colors[Math.floor(Math.random() * colors.length)],
                    60
                ));
            }
        }
        
        // Transição para game over
        if (endingAnimation.defeatAnimationFrame >= 90) {
            gameState = 'gameover';
            endingAnimation.active = false;
        }
    }
}

function drawGameOverScreen() {
    // Tela preta completa
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Mensagem de vitória
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 72px Arial';
    ctx.textAlign = 'center';
    ctx.shadowBlur = 20;
    ctx.shadowColor = '#FFD700';
    ctx.fillText(endingAnimation.winMessage, canvas.width / 2, canvas.height / 2 - 50);
    ctx.shadowBlur = 0;
    
    // Instruções
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px Arial';
    ctx.fillText('Pressione ESPAÇO para jogar novamente', canvas.width / 2, canvas.height / 2 + 50);
    ctx.fillText('Pressione ESC para voltar ao menu', canvas.width / 2, canvas.height / 2 + 100);
    
    ctx.textAlign = 'left';
}

// Game Loop
function gameLoop() {
    if (gameState === 'playing') {
        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Draw map
        drawMap();
        
        // Update and draw particles
        for (let i = particles.length - 1; i >= 0; i--) {
            particles[i].update();
            particles[i].draw();
            
            if (particles[i].isDead()) {
                particles.splice(i, 1);
            }
        }
        
        // Update and draw players
        player1.update();
        player2.update();
        
        player1.draw();
        player2.draw();
        
        // Check combat
        checkCombat();
        
        // Draw HUD
        drawHUD();
        
        // Check game over
        checkGameOver();
        
        requestAnimationFrame(gameLoop);
    } else if (gameState === 'ending') {
        // Continua desenhando o jogo no fundo
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawMap();
        
        // Draw particles
        for (let i = particles.length - 1; i >= 0; i--) {
            particles[i].update();
            particles[i].draw();
            
            if (particles[i].isDead()) {
                particles.splice(i, 1);
            }
        }
        
        // Desenha os jogadores de acordo com a fase
        if (endingAnimation.defeatAnimationPhase === 'knockback' || 
            endingAnimation.defeatAnimationPhase === 'explode') {
            // Desenha ambos, mas o perdedor está sendo arremessado
            if (endingAnimation.winner) endingAnimation.winner.draw();
            if (endingAnimation.loser && endingAnimation.defeatAnimationPhase === 'knockback') {
                endingAnimation.loser.draw();
            }
        } else {
            // Na fase de vitória, só mostra o vencedor
            if (endingAnimation.winner) endingAnimation.winner.draw();
        }
        
        drawHUD();
        
        // Animação de derrota
        drawEndingAnimation();
        
        requestAnimationFrame(gameLoop);
    } else if (gameState === 'gameover') {
        // Tela final estática
        drawGameOverScreen();
        requestAnimationFrame(gameLoop);
    } else {
        // Stop the game loop when not playing
        gameLoopRunning = false;
    }
}

// Input Handling
document.addEventListener('keydown', (e) => {
    if (gameState === 'playing') {
        player1.keys[e.key.toLowerCase()] = true;
        player2.keys[e.key] = true;
        
        // ESC para voltar ao menu
        if (e.key === 'Escape') {
            returnToMenu();
        }
    }
    
    if (gameState === 'ending') {
        // Permite pular a animação
        if (e.key === ' ') {
            gameState = 'gameover';
            endingAnimation.active = false;
        }
    }
    
    if (gameState === 'gameover') {
        if (e.key === ' ') {
            initPlayers();
            particles = [];
            gameTimer = 90;
            startTimer();
            gameState = 'playing';
            
            // Reinicia o game loop se necessário
            if (!gameLoopRunning) {
                gameLoopRunning = true;
                gameLoop();
            }
        }
        
        if (e.key === 'Escape') {
            returnToMenu();
        }
    }
});

document.addEventListener('keyup', (e) => {
    if (gameState === 'playing') {
        player1.keys[e.key.toLowerCase()] = false;
        player2.keys[e.key] = false;
    }
});

// Menu System
const menuElement = document.getElementById('menu');
const startBtn = document.getElementById('startBtn');
const mapButtons = document.querySelectorAll('.map-btn');

mapButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        mapButtons.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedMap = parseInt(btn.getAttribute('data-map'));
    });
});

startBtn.addEventListener('click', () => {
    menuElement.classList.add('hidden');
    gameState = 'playing';
    initPlayers();
    gameTimer = 90;
    startTimer();
    
    // Só inicia o game loop se não estiver rodando
    if (!gameLoopRunning) {
        gameLoopRunning = true;
        gameLoop();
    }
});

// Funções auxiliares
function startTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
    }
    
    timerInterval = setInterval(() => {
        if (gameState === 'playing') {
            gameTimer--;
            if (gameTimer < 0) gameTimer = 0;
        }
    }, 1000);
}

function returnToMenu() {
    gameState = 'menu';
    menuElement.classList.remove('hidden');
    gameLoopRunning = false; // Reset the game loop flag
    
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
    
    particles = [];
    gameTimer = 90;
    
    // Reset ending animation
    endingAnimation.active = false;
    endingAnimation.frame = 0;
    endingAnimation.defeatAnimationFrame = 0;
    endingAnimation.defeatAnimationPhase = 'knockback';
    endingAnimation.winner = null;
    endingAnimation.loser = null;
    endingAnimation.winMessage = '';
    endingAnimation.fadeAlpha = 0;
}

// Initialize
ctx.fillStyle = '#2c3e50';
ctx.fillRect(0, 0, canvas.width, canvas.height);
