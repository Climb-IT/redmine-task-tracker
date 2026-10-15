function Button(props) {
  const { children, onClick } = props;
  return (
    <button onClick={onClick} disabled={props.disabled} class={`form-btn ${props.class || ""}`.trim()}>
      {children}
    </button>
  );
}

export default Button;
