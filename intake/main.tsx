import {createRoot} from "react-dom/client";
import DropPage from "../src/DropPage";

const root = createRoot(document.getElementById("root")!);
function render() {
    const token = location.hash.slice(1);
    root.render(/^drop_[a-f0-9]{36}$/.test(token)
        ? <DropPage key={token} token={token}/>
        : <main><p>请使用完整的收件链接打开。</p></main>);
}
window.addEventListener("hashchange", render);
render();
