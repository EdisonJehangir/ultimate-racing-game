export function TitleEmblem() {
  return (
    <div className="flex flex-col items-start gap-2 select-none">
      <svg
        width="360"
        height="88"
        viewBox="0 0 360 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Apex Drift 3D"
        className="w-[260px] sm:w-[320px] md:w-[360px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.58)]"
      >
        {/* Automotive aerodynamic chevron badge */}
        <path
          d="M6 22L28 6H52L26 30L48 54H24L6 34V22Z"
          fill="#d97706"
        />
        <path
          d="M28 6H52L34 22H18L28 6Z"
          fill="#fbbf24"
        />
        {/* Crisp wordmark */}
        <text
          x="64"
          y="46"
          fill="#f8fafc"
          stroke="#0b0f17"
          strokeWidth="4"
          paintOrder="stroke fill"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="700"
          fontSize="44"
          letterSpacing="2"
        >
          APEX DRIFT
        </text>
        {/* Accent speed slash rule */}
        <path d="M64 60H278L270 65H64V60Z" fill="#f59e0b" />
        <text
          x="288"
          y="67"
          fill="#f8fafc"
          stroke="#0b0f17"
          strokeWidth="2.5"
          paintOrder="stroke fill"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="600"
          fontSize="17"
          letterSpacing="3.5"
        >
          EXPY
        </text>
      </svg>
    </div>
  );
}
