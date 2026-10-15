export default function Icon(props) {
  return (
    <button
      type="button"
      class={`icon ${props.class || ""}`.trim()}
      classList={props.classList}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.label}
      title={props.title || props.label}
      style={{
        "--icon-size": props.size || "24px",
        "--icon-color": props.color || "#fff",
      }}
    >
      {props.children}
    </button>
  );
}
