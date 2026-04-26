export default function Spinner({ size = 20 }: { size?: number }) {
  return (
    <div
      className="inline-block animate-spin rounded-full border-2 border-indigo-500 border-t-transparent"
      style={{ width: size, height: size }}
    />
  )
}
