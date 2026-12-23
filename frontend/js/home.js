// AgriSmart Home Page - 3D glass cards, icon shuffle & dynamic backgrounds

document.addEventListener('DOMContentLoaded', function () {
    'use strict';

    const backgroundContainer = document.querySelector('.background-container');
    const DEFAULT_BACKGROUND = '/images/main-page-background1.jpg';

    // Card configurations: icons, background images and icon selectors
    const cardConfigs = {
        farmEnv: {
            card: document.getElementById('farmEnvCard'),
            icons: ['/images/farm-env1.png', '/images/farm-env2.png', '/images/farm-env3.png'],
            backgrounds: [
                '/images/MainPageBackgrounds/FarmEnvirnoment/1.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/2.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/3.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/4.jpg',
                '/images/MainPageBackgrounds/FarmEnvirnoment/5.jpg'
            ]
        },
        dashboard: {
            card: document.getElementById('dashboardCard'),
            target: '/dashboard',
            icons: ['/images/dashboard1.png', '/images/dashboard2.png', '/images/dashboard3.png'],
            backgrounds: [
                '/images/MainPageBackgrounds/Dashboard/1.jpg',
                '/images/MainPageBackgrounds/Dashboard/2.jpg',
                '/images/MainPageBackgrounds/Dashboard/3.jpg'
            ]
        },
        sensorSim: {
            card: document.getElementById('sensorSimCard'),
            icons: ['/images/sensorsimulator1.png', '/images/sensorsimulator2.png', '/images/sensorsimulator3.png'],
            backgrounds: [
                '/images/MainPageBackgrounds/SensorSimulator/1.jpg',
                '/images/MainPageBackgrounds/SensorSimulator/2.jpg',
                '/images/MainPageBackgrounds/SensorSimulator/3.jpg',
                '/images/MainPageBackgrounds/SensorSimulator/4.jpg'
            ]
        }
    };

    const activeCards = Object.values(cardConfigs).filter((config) => config.card);
    if (activeCards.length === 0) return;

    let currentBackground = DEFAULT_BACKGROUND;
    let resetTimer = null;

    // Preload every image so transitions are smooth
    const preloadUrls = [DEFAULT_BACKGROUND];
    activeCards.forEach((config) => {
        preloadUrls.push(...config.icons, ...config.backgrounds);
    });
    preloadUrls.forEach((url) => {
        const img = new Image();
        img.src = url;
    });

    // ----------------------------------------------------------------------
    // Background crossfade
    // ----------------------------------------------------------------------
    if (backgroundContainer) {
        const initialImg = document.getElementById('bg-image');
        if (initialImg) initialImg.classList.add('is-active');

        function changeBackground(newUrl) {
            if (newUrl === currentBackground) return;
            currentBackground = newUrl;

            const currentLayer = backgroundContainer.querySelector('img.is-active');

            const newImg = document.createElement('img');
            newImg.src = newUrl;
            newImg.alt = '';
            newImg.setAttribute('aria-hidden', 'true');
            backgroundContainer.appendChild(newImg);

            // Force a reflow so the opacity transition always runs
            void newImg.offsetWidth;
            newImg.classList.add('is-active');

            if (currentLayer) {
                currentLayer.classList.remove('is-active');
                const removeOld = () => currentLayer.remove();
                currentLayer.addEventListener('transitionend', removeOld, { once: true });
                setTimeout(removeOld, 1200); // fallback when transitionend does not fire
            }
        }

        window._homeChangeBackground = changeBackground;
    }

    // ----------------------------------------------------------------------
    // Icon switching (immediate on icon area hover)
    // ----------------------------------------------------------------------
    function initIconShuffle(cardType, config) {
        const icons = Array.from(config.card.querySelectorAll('.card-icon-container .icon'));
        const iconStage = config.card.querySelector('.card-icon-container');
        if (icons.length === 0 || !iconStage) return;

        let currentIndex = Math.max(0, icons.findIndex((icon) => icon.classList.contains('active')));

        function showIcon(nextIndex) {
            icons.forEach((icon, i) => {
                icon.classList.toggle('active', i === nextIndex);
                icon.classList.remove('switching', 'fade-out');
            });
        }

        iconStage.addEventListener('mouseenter', function () {
            currentIndex = (currentIndex + 1) % icons.length;
            showIcon(currentIndex);
        });

        // Open the linked page when a card has a target
        if (config.target) {
            icons.forEach(function (icon) {
                icon.classList.add('is-link');
                icon.addEventListener('click', function (event) {
                    event.stopPropagation();
                    window.location.href = config.target;
                });
            });
            iconStage.classList.add('is-link');
        }

        // Keyboard support for cards
        config.card.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (config.target) {
                    window.location.href = config.target;
                    return;
                }
                const nextIndex = (currentIndex + 1) % icons.length;
                currentIndex = nextIndex;
                showIcon(currentIndex);
            }
        });
    }

    // ----------------------------------------------------------------------
    // Card hover: random background + icon shuffle setup + 3D tilt
    // ----------------------------------------------------------------------
    function initCard(cardType, config) {
        const { card } = config;

        initIconShuffle(cardType, config);

        card.addEventListener('mouseenter', function () {
            if (resetTimer) {
                clearTimeout(resetTimer);
                resetTimer = null;
            }
            if (config.backgrounds.length > 0 && window._homeChangeBackground) {
                const pick = config.backgrounds[Math.floor(Math.random() * config.backgrounds.length)];
                window._homeChangeBackground(pick);
            }
        });

        card.addEventListener('mouseleave', function () {
            card.style.transform = '';
            if (resetTimer) clearTimeout(resetTimer);
            resetTimer = setTimeout(function () {
                const anyHovered = activeCards.some((c) => c.card.matches(':hover'));
                if (!anyHovered && window._homeChangeBackground) {
                    window._homeChangeBackground(DEFAULT_BACKGROUND);
                }
            }, 1800);
        });

        // 3D tilt with mouse position
        card.addEventListener('mousemove', function (event) {
            if (window.matchMedia('(max-width: 1023px)').matches) return;

            const rect = card.getBoundingClientRect();
            const x = event.clientX - rect.left;
            const y = event.clientY - rect.top;
            const rotateX = ((y - rect.height / 2) / rect.height) * -10;
            const rotateY = ((x - rect.width / 2) / rect.width) * 10;

            card.style.transform =
                'perspective(1000px) rotateX(' + rotateX.toFixed(2) + 'deg) rotateY(' + rotateY.toFixed(2) + 'deg) translateY(-8px) scale(1.02)';
        });

        // Soft particles following the pointer
        card.addEventListener('mousemove', function (event) {
            if (Math.random() > 0.12) return;

            const particle = document.createElement('div');
            const tx = (Math.random() - 0.5) * 90;
            const ty = (Math.random() - 0.5) * 90;

            particle.style.cssText =
                'position:fixed;' +
                'left:' + event.clientX + 'px;' +
                'top:' + event.clientY + 'px;' +
                'width:4px;height:4px;' +
                'background:var(--accent-green);' +
                'border-radius:50%;' +
                'pointer-events:none;z-index:30;' +
                '--tx:' + tx.toFixed(1) + 'px;' +
                '--ty:' + ty.toFixed(1) + 'px;' +
                'animation:particleFade 0.8s ease-out forwards;';

            document.body.appendChild(particle);
            setTimeout(() => particle.remove(), 800);
        });
    }

    Object.keys(cardConfigs).forEach((cardType) => {
        const config = cardConfigs[cardType];
        if (config.card) initCard(cardType, config);
    });
});
