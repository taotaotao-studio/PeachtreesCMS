export default function AdminBrandMark({ size = 24 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Minimalist outline peach (wider, gently compressed) with asymmetric bottom leaves */}
      <path
        d="M16 6.5C13 10 8 12.6 8 17.6C8 22.1 11.4 25.2 16 25.2C20.6 25.2 24 22.1 24 17.6C24 12.6 19 10 16 6.5Z"
        stroke="#d96b58"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right leaf (within peach right edge) */}
      <path
        d="M16.2 25.2C18.8 25.4 21.6 26.8 22.8 28.4C20.4 28.9 17.8 27.6 16.2 25.2Z"
        stroke="#4f8a65"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Smaller left leaf */}
      <path
        d="M15.8 25.2C14.3 25.5 12.8 26.4 12.1 27.4C13.6 27.6 15 26.7 15.8 25.2Z"
        stroke="#4f8a65"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Fountain pen nib accent */}
      <path
        d="M21.2 5.4L26.6 10.8L17.4 20L14.2 20.6L14.8 17.4L21.2 5.4Z"
        fill="#ffffff"
        stroke="#18181b"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19.4 8.8L23.2 12.6"
        stroke="#18181b"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}
