// AgriSmart Home Page - 3D Cards, Icon Shuffling & Background Animation

document.addEventListener('DOMContentLoaded', function() {
    // Card elements
    const farmEnvCard = document.getElementById('farmEnvCard');
    const dashboardCard = document.getElementById('dashboardCard');
    const sensorSimCard = document.getElementById('sensorSimCard');
    
    // Background image element
    const bgImage = document.getElementById('bg-image');
    
    // Icon configurations
    const cardConfigs = {
        farmEnv: {
            card: farmEnvCard,
            icons: [
                '/images/farm-env1.png',
                '/images/farm-env2.png',
                '/images/farm-env3.png'
            ],
            backgrounds: [
                '/images/MainPageBackgrounds/FarmEnvirnoment/1.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/2.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/3.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/4.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/5.jpg'
            ],
            iconSelectors: ['.icon-1-1', '.icon-1-2', '.icon-1-3']
        },
        dashboard: {
            card: dashboardCard,
            icons: [
                '/images/dashboard1.png',
                '/images/dashboard2.png',
                '/images/dashboard3.png'
            ],
            backgrounds: [
                '/images/MainPageBackgrounds/Dashboard/1.jpg',
                '/images/MainPageBackgrounds/Dashboard/2.jpg',
                '/images/MainPageBackgrounds/Dashboard/3.jpg'
            ],
            iconSelectors: ['.icon-2-1', '.icon-2-2', '.icon-2-3']
        },
        sensorSim: {
            card: sensorSimCard,
            icons: [
                '/images/sensorsimulator1.png',
                '/images/sensorsimulator2.png',
                '/images/sensorsimulator3.png'
            ],
            backgrounds: [
                '/images/MainPageBackgrounds/SensorSimulator/1.jpg',
                '/images/MainPageBackgrounds/SensorSimulator/2.jpg',
                '/images/MainPageBackgrounds/SensorSimulator/3.jpg',
                '/images/MainPageBackgrounds/SensorSimulator/4.jpg'
            ],
            iconSelectors: ['.icon-3-1', '.icon-3-2', '.icon-3-3']
        }
    };
    
    let currentBackground = '/images/main-page-background1.jpg';
    let isTransitioning = false;
    let iconIntervals = {};
    
    // Preload all images
    function preloadImages(urls) {
        urls.forEach(url => {
            const img = new Image();
            img.src = url;
        });
    }
    
    // Collect all image URLs for preloading
    const allImages = [
        '/images/main-page-background1.jpg',
        ...cardConfigs.farmEnv.icons,
        ...cardConfigs.farmEnv.backgrounds,
        ...cardConfigs.dashboard.icons,
        ...cardConfigs.dashboard.backgrounds,
        ...cardConfigs.sensorSim.icons,
        ...cardConfigs.sensorSim.backgrounds
    ];
    preloadImages(allImages);
    
    // Change background with smooth transition
    function changeBackground(newBg) {
        if (newBg === currentBackground) return;
        
        isTransitioning = true;
        
        // Create new image element for smooth transition
        const newImg = document.createElement('img');
        newImg.src = newBg;
        newImg.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            object-fit: cover;
            opacity: 0;
            transition: opacity 1s ease;
        `;
        
        document.querySelector('.background-container').appendChild(newImg);
        
        // Fade in new image
        requestAnimationFrame(() => {
            newImg.style.opacity = '1';
        });
        
        // Fade out old image and remove
        const oldImg = bgImage;
        oldImg.style.opacity = '0';
        
        setTimeout(() => {
            oldImg.remove();
            newImg.id = 'bg-image';
            currentBackground = newBg;
            isTransitioning = false;
        }, 1000);
    }
    
    // Shuffle icons on a card
    function shuffleIcons(config) {
        const icons = config.iconSelectors.map(sel => config.card.querySelector(sel));
        if (icons.some(i => !i)) return;
        
        // Find current active icon
        let currentIndex = icons.findIndex(icon => icon.classList.contains('active'));
        if (currentIndex === -1) currentIndex = 0;
        
        // Remove active from current
        icons[currentIndex].classList.remove('active');
        icons[currentIndex].classList.add('fade-out');
        
        // Get next icon (random but not current)
        let nextIndex;
        do {
            nextIndex = Math.floor(Math.random() * icons.length);
        } while (nextIndex === currentIndex && icons.length > 1);
        
        // Add shuffling animation
        icons[nextIndex].classList.add('shuffling');
        
        // After animation completes
        setTimeout(() => {
            icons[nextIndex].classList.remove('shuffling', 'fade-out');
            icons[nextIndex].classList.add('active');
            
            // Clean up other icons
            icons.forEach((icon, i) => {
                if (i !== nextIndex) {
                    icon.classList.remove('active', 'shuffling', 'fade-out');
                }
            });
        }, 1500);
    }
    
    // Start icon shuffle interval for a card
    function startIconShuffle(config) {
        if (iconIntervals[config]) return;
        
        iconIntervals[config] = setInterval(() => {
            shuffleIcons(config);
        }, 2000); // Change every 2 seconds
    }
    
    // Stop icon shuffle interval
    function stopIconShuffle(config) {
        if (iconIntervals[config]) {
            clearInterval(iconIntervals[config]);
            delete iconIntervals[config];
        }
    }
    
    // Handle mouse enter on card
    function handleMouseEnter(cardType) {
        const config = cardConfigs[cardType];
        if (!config) return;
        
        // Change background
        if (config.backgrounds.length > 0) {
            const randomBg = config.backgrounds[Math.floor(Math.random() * config.backgrounds.length)];
            changeBackground(randomBg);
        }
        
        // Start icon shuffling
        startIconShuffle(cardType);
    }
    
    // Handle mouse leave on card
    function handleMouseLeave(cardType) {
        stopIconShuffle(cardType);
        
        // Reset to default background after delay
        setTimeout(() => {
            if (!isHoveringAnyCard()) {
                changeBackground('/images/main-page-background1.jpg');
            }
        }, 2000);
    }
    
    // Handle icon container hover - shuffle icons
    function handleIconHover(cardType) {
        const config = cardConfigs[cardType];
        if (!config) return;
        
        // Start icon shuffling
        startIconShuffle(cardType);
    }
    
    // Check if mouse is hovering any card
    function isHoveringAnyCard() {
        return farmEnvCard.matches(':hover') || 
               dashboardCard.matches(':hover') || 
               sensorSimCard.matches(':hover');
    }
    
    // Add event listeners to cards
    Object.keys(cardConfigs).forEach(cardType => {
        const config = cardConfigs[cardType];
        if (!config.card) return;
        
        // Card hover: change background
        config.card.addEventListener('mouseenter', () => handleMouseEnter(cardType));
        config.card.addEventListener('mouseleave', () => handleMouseLeave(cardType));
        
        // Icon container hover: shuffle icons
        const iconContainer = config.card.querySelector('.card-icon-container');
        if (iconContainer) {
            iconContainer.addEventListener('mouseenter', () => {
                handleIconHover(cardType);
            });
            iconContainer.addEventListener('mouseleave', () => {
                stopIconShuffle(cardType);
            });
        }
    });
    
    // Add 3D tilt effect on mouse move
    function handleTilt(e, card) {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        
        const rotateX = (y - centerY) / 15;
        const rotateY = (centerX - x) / 15;
        
        card.style.transform = `
            rotateX(${10 - rotateX}deg) 
            rotateY(${-5 + rotateY}deg)
        `;
    }
    
    function resetTilt(card) {
        card.style.transform = 'rotateX(10deg) rotateY(-5deg)';
    }
    
    // Apply tilt effect
    [farmEnvCard, dashboardCard, sensorSimCard].forEach(card => {
        if (!card) return;
        
        card.addEventListener('mousemove', (e) => handleTilt(e, card));
        card.addEventListener('mouseleave', () => resetTilt(card));
    });
    
    // Initial animation - stagger card appearance
    const cards = [farmEnvCard, dashboardCard, sensorSimCard].filter(c => c);
    cards.forEach((card, index) => {
        card.style.opacity = '0';
        card.style.transform = 'rotateX(10deg) rotateY(-5deg) translateY(50px)';
        
        setTimeout(() => {
            card.style.transition = 'all 0.8s cubic-bezier(0.68, -0.55, 0.265, 1.55)';
            card.style.opacity = '1';
            card.style.transform = 'rotateX(10deg) rotateY(-5deg) translateY(0)';
        }, 200 + index * 150);
    });
    
    // Scroll reveal for header
    const header = document.querySelector('.home-header');
    if (header) {
        header.style.opacity = '0';
        header.style.transform = 'translateY(-30px)';
        
        setTimeout(() => {
            header.style.transition = 'all 1s ease';
            header.style.opacity = '1';
            header.style.transform = 'translateY(0)';
        }, 100);
    }
    
    // Particle effect on mouse move (optional enhancement)
    function createParticle(x, y) {
        const particle = document.createElement('div');
        particle.style.cssText = `
            position: fixed;
            left: ${x}px;
            top: ${y}px;
            width: 6px;
            height: 6px;
            background: rgba(129, 199, 132, 0.6);
            border-radius: 50%;
            pointer-events: none;
            z-index: 100;
            animation: particleFade 1s ease-out forwards;
        `;
        
        document.body.appendChild(particle);
        
        setTimeout(() => particle.remove(), 1000);
    }
    
    // Add particle animation CSS
    const style = document.createElement('style');
    style.textContent = `
        @keyframes particleFade {
            0% { opacity: 1; transform: scale(1) translate(0, 0); }
            100% { opacity: 0; transform: scale(0) translate(var(--tx), var(--ty)); }
        }
    `;
    document.head.appendChild(style);
    
    // Optional: particles on card hover
    cards.forEach(card => {
        card.addEventListener('mousemove', (e) => {
            if (Math.random() < 0.1) {
                const tx = (Math.random() - 0.5) * 100;
                const ty = (Math.random() - 0.5) * 100;
                const particle = document.createElement('div');
                particle.style.cssText = `
                    position: fixed;
                    left: ${e.clientX}px;
                    top: ${e.clientY}px;
                    width: 4px;
                    height: 4px;
                    background: var(--accent-green);
                    border-radius: 50%;
                    pointer-events: none;
                    z-index: 100;
                    --tx: ${tx}px;
                    --ty: ${ty}px;
                    animation: particleFade 0.8s ease-out forwards;
                `;
                document.body.appendChild(particle);
                setTimeout(() => particle.remove(), 800);
            }
        });
    });
    
    console.log('AgriSmart Home Page loaded with 3D cards, icon shuffling & dynamic backgrounds!');
});
