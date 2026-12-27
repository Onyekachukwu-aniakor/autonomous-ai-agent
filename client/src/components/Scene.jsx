// The picture behind the dashboard's greeting. Its colours come from the look.
const STARS = [[610, 40], [690, 84], [748, 30], [820, 66], [1020, 28], [1090, 80], [1150, 44], [560, 100], [655, 130], [1175, 120], [980, 110]];
const HOUSES = [[742, 206, 1], [800, 196, 1.2], [1092, 194, 1.1]];

export default function Scene() {
  return (
    <svg viewBox="0 0 1200 330" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="var(--sky1)" />
          <stop offset=".85" stopColor="var(--sky2)" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="var(--glow)" stopOpacity=".95" />
          <stop offset="1" stopColor="var(--glow)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1200" height="330" fill="url(#sky)" />
      <g className="stars" fill="#fff">{STARS.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i % 3 ? 1.4 : 2.2} />)}</g>
      <circle className="orb" cx="905" r="130" fill="url(#glow)" />
      <circle className="orb" cx="905" r="44" fill="var(--sun)" />
      <g fill="var(--cloud)" opacity=".85">
        <path d="M1010 92a20 20 0 0138-8 17 17 0 0128 10 13 13 0 010 24h-62a13 13 0 01-4-26z" />
        <path className="small-cloud" d="M690 74a14 14 0 0127-6 12 12 0 0120 7 9 9 0 010 17h-44a9 9 0 01-3-18z" />
      </g>
      <path d="M0 232C160 150 300 190 460 206S760 130 930 180s200 0 270-24v174H0z" fill="var(--hill1)" />
      <path d="M0 262c150-50 330-40 520-10s330-60 480-34 150 20 200 6v106H0z" fill="var(--hill2)" />
      <g>{HOUSES.map(([x, y, size]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          <path d="M0 0h40v34H0z" fill="var(--wall)" />
          <path d="M-6 2L20-20 46 2z" fill="var(--roof)" />
          <path d="M7 9h9v9H7zM24 9h9v9h-9z" fill="var(--window)" />
          <path d="M16 21h9v13h-9z" fill="var(--roof)" />
        </g>
      ))}</g>
      <path d="M0 286c240-34 460-30 700-20s360-16 500-24v88H0z" fill="var(--hill3)" />
      <g fill="var(--hill2)">
        <path d="M1012 262l14-44 14 44zM1042 264l11-34 11 34zM690 268l12-38 12 38z" />
      </g>
      <path d="M0 294h1200v36H0z" fill="var(--road)" />
      <path d="M0 313h1200" stroke="var(--dash)" strokeWidth="3" strokeDasharray="26 22" opacity=".7" />
      <g className="van">
        <ellipse cx="905" cy="312" rx="92" ry="6" fill="#0005" />
        <path d="M826 226a8 8 0 018-8h92v84h-100z" fill="var(--van)" />
        <path d="M926 238h34c8 0 13 4 17 11l12 22a14 14 0 012 7v24h-65z" fill="var(--van2)" />
        <path d="M936 247h21c5 0 8 2 10 6l9 18h-40z" fill="var(--window)" />
        <path d="M826 282h100v20H826z" fill="#0002" />
        <path d="M983 280h8v9h-8z" fill="#ffe9a8" />
        <path d="M856 240h38v32h-38z" fill="#e8bd84" />
        <path d="M871 240h8v32h-8z" fill="#c58f52" />
        <g fill="#1c2524">
          <circle cx="856" cy="302" r="14" />
          <circle cx="960" cy="302" r="14" />
        </g>
        <g fill="#cfd9d6">
          <circle cx="856" cy="302" r="6" />
          <circle cx="960" cy="302" r="6" />
        </g>
      </g>
    </svg>
  );
}
