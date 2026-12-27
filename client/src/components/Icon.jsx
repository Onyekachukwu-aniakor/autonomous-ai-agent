const PATHS = {
  home: 'M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5',
  check: 'M9 12l2.5 2.5L16 9.5M12 3a9 9 0 100 18 9 9 0 000-18',
  chat: 'M4 5h16v11H9l-5 4z',
  box: 'M3 7.5L12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9',
  clock: 'M12 7v5l3.5 2M12 3a9 9 0 100 18 9 9 0 000-18',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 4.5a3.5 3.5 0 010 6M18 14.5c2 .7 3.2 2.6 3.5 5.5',
  plus: 'M12 5v14M5 12h14',
  cloud: 'M7 18a4.5 4.5 0 01-.5-9A6 6 0 0118 10a4 4 0 01-.5 8zM12 10v3M12 15.5v.1',
  chart: 'M4 20V4M4 20h16M8 16v-4M12.5 16V8M17 16v-6',
  gear: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
  badge: 'M5 4h14v16H5zM12 11a2 2 0 100-4 2 2 0 000 4M8.5 16.5c.4-2 1.7-3 3.5-3s3.1 1 3.5 3',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  find: 'M11 4a7 7 0 100 14 7 7 0 000-14M16 16l4.5 4.5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  out: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4',
  close: 'M6 6l12 12M18 6L6 18',
};

export default function Icon({ name, className = 'size-5' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
