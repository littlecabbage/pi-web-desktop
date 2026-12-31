export default function reply(card) {
  const button = document.createElement("button");
  button.textContent = "Reply " + card.props.id;
  button.onclick = () => card.send(button.textContent);
  card.el.append(button);
}
