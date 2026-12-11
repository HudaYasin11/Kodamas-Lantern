const base = new URL("../assets/", import.meta.url);

export function surface(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
}

export function halo(color) {
    const canvas = surface(128, 128), ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    return canvas;
}

function substitute(key) {
    const canvas = surface(100, 100), c = canvas.getContext("2d");
    const oval = (x, y, rx, ry, color) => {
        c.fillStyle = color;
        c.beginPath(); c.ellipse(x,y,rx,ry,0,0,2*Math.PI); c.fill();
    };
    if (key.startsWith("level")) {
        const g = c.createLinearGradient(0,0,0,100);
        g.addColorStop(0,"#183d43"); g.addColorStop(.55,"#74876a"); g.addColorStop(1,"#304c43");
        c.fillStyle=g; c.fillRect(0,0,100,100);
    } else if (key === "grass" || key === "swamp") {
        c.fillStyle = key === "grass" ? "#63825c" : "#356269"; c.fillRect(0,0,100,100);
        for(let i=0;i<15;i++) oval(i*37%100,i*23%100,5,1,"#a8c8a3");
    } else if (key === "tree" || key === "shrine") {
        c.fillStyle="#634e3d"; c.fillRect(41,44,17,52);
        oval(50,34,38,31,key==="tree"?"#355a4b":"#94b577");
        if(key==="shrine") oval(50,63,6,10,"#ffe5a4");
    } else if (key === "gate") {
        c.fillStyle="#a25641"; c.fillRect(22,25,8,70); c.fillRect(70,25,8,70);
        c.fillRect(12,19,76,8); c.fillRect(20,39,60,6);
    } else if (key === "rock") {
        oval(50,68,37,24,"#64746a"); oval(43,56,25,10,"#819569");
    } else if (key === "spark" || key === "shard" || key === "ember") {
        c.fillStyle=key==="shard"?"#bcfcff":key==="spark"?"#ffe7a4":"#ffa76a";
        c.beginPath(); c.moveTo(50,2); c.lineTo(72,55); c.lineTo(50,98); c.lineTo(28,55); c.fill();
    } else if(key==="smoke" || key==="glow") {
        return halo(key==="glow"?"#ffd998":"#a6b2ad");
    } else if (/lantern|bell|brazier/.test(key)) {
        c.fillStyle="#584739"; c.fillRect(42,40,16,56);
        oval(50,36,23,27,key.endsWith("unlit")?"#797b65":"#edc575");
    } else {
        oval(50,56,29,35,key==="pip"?"#f0edcf":"#847696");
        oval(61,50,4,5,"#26322e");
    }
    return canvas;
}

export async function loadAssets(progress) {
    let files = {};
    try {
        const response = await fetch(new URL("manifest.json", base), {cache:"no-cache"});
        if (response.ok) files = await response.json();
    } catch { /* Every lookup also has a lazy fallback. */ }
    const images = new Map(), supplied = new Set();
    let done = 0;
    const entries = Object.entries(files);
    await Promise.all(entries.map(async ([key, file]) => {
        try {
            const response = await fetch(new URL(file, base), {cache:"no-cache"});
            if (!response.ok) throw Error("missing");
            const url = URL.createObjectURL(await response.blob());
            try {
                const img = new Image(); img.src = url; await img.decode();
                images.set(key,img); supplied.add(key);
            } finally { URL.revokeObjectURL(url); }
        } catch { images.set(key,substitute(key)); }
        progress(++done,entries.length);
    }));
    return { supplied, get(key) {
        if (!images.has(key)) images.set(key, substitute(key));
        return images.get(key);
    }};
}

