#!/usr/bin/env python3
"""
本地 PaintDeck & ComfyUI 原生浏览器界面 <-> Google Colab 透明代理桥（默认监听 127.0.0.1:18188）。
作用：
1. 本机浏览器直接打开 http://127.0.0.1:18188 即可免密码使用完整的云端 Colab L4 ComfyUI 原生可视化画布；
2. 同时本机 PaintDeck 远程节点永远固定指向 http://127.0.0.1:18188；
3. 将 HTTP REST、前端静态资源、大图下载与 WebSocket (/ws) 全部经本地代理（默认 http://127.0.0.1:7897）
   转发至 Colab Cloudflare Tunnel，并自动附加 Authorization: Bearer <TOKEN>；
4. 零改动 PaintDeck 源码，透明解决 Windows PaintDeck -> Linux Colab 跨平台差异（兼容 /prompt 与 /api/prompt、
   /object_info 与 /api/object_info）。
"""
import argparse
import asyncio
import json
from pathlib import Path
import sys
import aiohttp
from aiohttp import web

HOP_BY_HOP = {
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailers", "transfer-encoding", "upgrade", "host", "content-length",
    "content-encoding", "origin", "referer",
}

PATH_FIELDS = {"lora_name", "unet_name", "clip_name", "vae_name", "ckpt_name", "control_net_name", "model_name", "image"}


def patch_object_info_node(node_name: str, spec: dict, local_input_dir: Path | None):
    if not isinstance(spec, dict):
        return
    inp = spec.get("input")
    if not isinstance(inp, dict):
        return
    for group in ("required", "optional"):
        grp = inp.get(group)
        if not isinstance(grp, dict):
            continue
        for field, fspec in grp.items():
            if not (isinstance(fspec, list) and fspec and isinstance(fspec[0], list)):
                continue
            opts = fspec[0]
            if not opts or not isinstance(opts[0], str):
                continue
            if field in PATH_FIELDS or field.endswith("_name"):
                existing = set(opts)
                extras = []
                for item in opts:
                    if isinstance(item, str) and "/" in item:
                        win_item = item.replace("/", "\\")
                        if win_item not in existing:
                            existing.add(win_item)
                            extras.append(win_item)
                if extras:
                    opts.extend(extras)
            if node_name in ("LoadImage", "LoadImageMask") and field == "image" and local_input_dir and local_input_dir.is_dir():
                existing = set(opts)
                for p in local_input_dir.rglob("*"):
                    if p.is_file():
                        rel = p.relative_to(local_input_dir).as_posix()
                        for cand in (rel, rel.replace("/", "\\")):
                            if cand not in existing:
                                existing.add(cand)
                                opts.append(cand)


def rewrite_object_info_bytes(raw: bytes, local_input_dir: Path | None) -> bytes:
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        return raw
    if not isinstance(data, dict):
        return raw
    for node_name, spec in data.items():
        patch_object_info_node(node_name, spec, local_input_dir)
    return json.dumps(data, ensure_ascii=False).encode("utf-8")


def normalize_prompt_slashes(raw: bytes) -> bytes:
    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception:
        return raw
    prompt = payload.get("prompt")
    if isinstance(prompt, dict):
        for node in prompt.values():
            if not isinstance(node, dict):
                continue
            inputs = node.get("inputs")
            if not isinstance(inputs, dict):
                continue
            for k, v in list(inputs.items()):
                if isinstance(v, str) and "\\" in v and (k in PATH_FIELDS or k.endswith("_name")):
                    inputs[k] = v.replace("\\", "/")
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


async def handle_all(request: web.Request):
    target_base: str = request.app["target"]
    token: str = request.app["token"]
    proxy_url: str | None = request.app["proxy"]
    local_input_dir: Path | None = request.app["local_input"]
    session: aiohttp.ClientSession = request.app["client"]

    auth_headers = {"Authorization": f"Bearer {token}"}
    target_url = f"{target_base}{request.path_qs}"
    path = request.path

    # WebSocket 透传（经系统代理直连 Colab，同时支持 ComfyUI 原生浏览器实时预览与 PaintDeck）
    if request.headers.get("Upgrade", "").lower() == "websocket":
        ws_server = web.WebSocketResponse(max_msg_size=64 * 1024 * 1024)
        await ws_server.prepare(request)
        ws_target = target_url.replace("https://", "wss://", 1).replace("http://", "ws://", 1)
        try:
            async with session.ws_connect(
                ws_target,
                headers=auth_headers,
                proxy=proxy_url,
                max_msg_size=64 * 1024 * 1024,
                heartbeat=25,
            ) as ws_client:
                async def c2s():
                    async for msg in ws_server:
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            await ws_client.send_str(msg.data)
                        elif msg.type == aiohttp.WSMsgType.BINARY:
                            await ws_client.send_bytes(msg.data)
                        elif msg.type == aiohttp.WSMsgType.CLOSE:
                            await ws_client.close()

                async def s2c():
                    async for msg in ws_client:
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            await ws_server.send_str(msg.data)
                        elif msg.type == aiohttp.WSMsgType.BINARY:
                            await ws_server.send_bytes(msg.data)
                        elif msg.type == aiohttp.WSMsgType.CLOSE:
                            await ws_server.close()

                await asyncio.gather(c2s(), s2c(), return_exceptions=True)
        except Exception as e:
            print(f"[bridge ws] {e}", file=sys.stderr, flush=True)
        return ws_server

    fwd_headers = {
        k: v for k, v in request.headers.items()
        if k.lower() not in HOP_BY_HOP and k.lower() != "authorization"
    }
    fwd_headers.update(auth_headers)
    body = await request.read()
    if request.method == "POST" and path in ("/prompt", "/api/prompt") and body:
        body = normalize_prompt_slashes(body)

    try:
        async with session.request(
            request.method,
            target_url,
            headers=fwd_headers,
            data=body,
            proxy=proxy_url,
            allow_redirects=False,
        ) as resp:
            resp_headers = {k: v for k, v in resp.headers.items() if k.lower() not in HOP_BY_HOP}
            data = await resp.read()
            # 仅对 PaintDeck 的无前缀 /object_info 注入 Windows 反斜杠别名；
            # 浏览器原生前端 /api/object_info 保持纯 Linux 正斜杠，避免下拉列表重复出现两份同名项
            if resp.status == 200 and request.method == "GET" and (path == "/object_info" or path.startswith("/object_info/")):
                data = rewrite_object_info_bytes(data, local_input_dir)
            return web.Response(status=resp.status, headers=resp_headers, body=data)
    except Exception as e:
        return web.json_response({"error": f"bridge upstream error: {e}"}, status=502)


async def main_async(args):
    app = web.Application(client_max_size=512 * 1024 * 1024)
    app["target"] = args.target.rstrip("/")
    app["token"] = args.token
    app["proxy"] = args.proxy or None
    app["local_input"] = Path(args.local_input) if args.local_input else None
    app["client"] = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=900))
    app.router.add_route("*", "/{tail:.*}", handle_all)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", args.port)
    await site.start()
    print(json.dumps({
        "bridge": "ready",
        "listen": f"http://127.0.0.1:{args.port}",
        "target": app["target"],
        "proxy": app["proxy"],
        "local_input": str(app["local_input"]),
    }), flush=True)
    try:
        while True:
            await asyncio.sleep(3600)
    finally:
        await app["client"].close()
        await runner.cleanup()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--target", required=True)
    p.add_argument("--token", required=True)
    p.add_argument("--port", type=int, default=18188)
    p.add_argument("--proxy", default="http://127.0.0.1:7897")
    p.add_argument("--local-input", default=r"E:\AI\ComfyUI-aki\ComfyUI-aki-v1.6\ComfyUI\input")
    args = p.parse_args()
    asyncio.run(main_async(args))


if __name__ == "__main__":
    main()
