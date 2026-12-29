export function ModyZoneLogo() {
  return (
    <div className="mody-logo-wrap relative mx-auto flex flex-col items-center select-none" dir="ltr" aria-label="Mody zone">
      <svg
        viewBox="0 0 420 158"
        className="h-auto w-full max-w-[340px] overflow-visible sm:max-w-[390px]"
        role="img"
        aria-label="Mody zone"
      >
        <defs>
          <linearGradient id="modyFill" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="52%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="zoneFill" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="58%" stopColor="#e7e5e4" />
            <stop offset="100%" stopColor="#a8a29e" />
          </linearGradient>
          <filter id="comicDrop" x="-15%" y="-15%" width="130%" height="145%">
            <feDropShadow dx="0" dy="6" stdDeviation="0" floodColor="#090705" floodOpacity="0.95" />
            <feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#f59e0b" floodOpacity="0.24" />
          </filter>
        </defs>

        {/* Subtle glowing cartoon backdrop shape */}
        <g className="mody-logo-bob">
          {/* Playful spooky little peek-a-boo critter sitting atop M */}
          <g className="mody-critter" transform="translate(88, 12)">
            <path
              d="M0 30 Q-2 8 11 14 Q18 2 26 14 Q38 8 36 30 Z"
              fill="#29201a"
              stroke="#090705"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <g className="mody-blink">
              <ellipse cx="12" cy="21" rx="4.2" ry="4.8" fill="#fef3c7" stroke="#090705" strokeWidth="1.8" />
              <ellipse cx="24" cy="21" rx="4.2" ry="4.8" fill="#fef3c7" stroke="#090705" strokeWidth="1.8" />
              <circle cx="13" cy="21.5" r="1.9" fill="#090705" />
              <circle cx="23" cy="21.5" r="1.9" fill="#090705" />
              <circle cx="13.7" cy="20.4" r="0.8" fill="#fff" />
              <circle cx="23.7" cy="20.4" r="0.8" fill="#fff" />
            </g>
          </g>

          {/* Main comic wordmark: Mody */}
          <g filter="url(#comicDrop)" transform="rotate(-3, 210, 68)">
            <text
              x="210"
              y="90"
              textAnchor="middle"
              fontFamily="Fredoka, 'Tajawal', sans-serif"
              fontWeight="700"
              fontSize="86"
              letterSpacing="1"
              fill="url(#modyFill)"
              stroke="#090705"
              strokeWidth="12"
              paintOrder="stroke fill"
              strokeLinejoin="round"
            >
              Mody
            </text>
            {/* Blinking cartoon eyes tucked playfully on the top-right */}
            <g className="mody-spark" transform="translate(328, 34)">
              <path
                d="M0 -10 L3 -3 L10 0 L3 3 L0 10 L-3 3 L-10 0 L-3 -3 Z"
                fill="#fef08a"
                stroke="#090705"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* Secondary comic wordmark: zone */}
          <g className="mody-zone-tilt" filter="url(#comicDrop)">
            <text
              x="224"
              y="142"
              textAnchor="middle"
              fontFamily="Fredoka, 'Tajawal', sans-serif"
              fontWeight="700"
              fontSize="58"
              letterSpacing="3"
              fill="url(#zoneFill)"
              stroke="#090705"
              strokeWidth="10"
              paintOrder="stroke fill"
              strokeLinejoin="round"
            >
              zone
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
}
