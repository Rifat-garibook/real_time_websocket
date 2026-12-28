# Real-Time News WebSocket Server (Flutter Practice)

Flutter app-e real-time WebSocket practice korar jonno ekta lightweight Node.js WebSocket server.

## 1. Server Run Kora

```bash
cd C:\Users\User\.gemini\antigravity\scratch\news-websocket-server
node server.js
```

Server start hole:
- **Admin Publisher UI (Browser):** `http://localhost:8080`
- **WebSocket URL (iOS Simulator / Web / Desktop):** `ws://localhost:8080`
- **WebSocket URL (Android Emulator):** `ws://10.0.2.2:8080`
- **WebSocket URL (Real Phone, same Wi-Fi):** terminal-e dekhano `ws://<YOUR-PC-IP>:8080`

---

## 2. WebSocket Event Format (Server -> Flutter)

### `initial_news` (Connect korar sathe sathe ashe)
```json
{
  "type": "initial_news",
  "data": [
    {
      "id": "uuid",
      "title": "News Title",
      "body": "News details...",
      "category": "Tech",
      "publishedAt": "2026-12-28T12:00:00.000Z"
    }
  ]
}
```

### `new_news` (Notun news publish holei real-time ashe)
```json
{
  "type": "new_news",
  "data": {
    "id": "uuid",
    "title": "Breaking News!",
    "body": "Live update...",
    "category": "Breaking",
    "publishedAt": "2026-12-28T12:05:00.000Z"
  }
}
```

### `delete_news` (News delete hole ashe)
```json
{
  "type": "delete_news",
  "data": { "id": "uuid" }
}
```

### `client_count` (Koyjon connected ache)
```json
{
  "type": "client_count",
  "data": { "count": 2 }
}
```

---

## 3. Flutter Example (`web_socket_channel`)

`pubspec.yaml`-e package add koro:
```bash
flutter pub add web_socket_channel
```

Tarpor ekta screen-e eivabe use koro:

```dart
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

class LiveNewsScreen extends StatefulWidget {
  const LiveNewsScreen({super.key});

  @override
  State<LiveNewsScreen> createState() => _LiveNewsScreenState();
}

class _LiveNewsScreenState extends State<LiveNewsScreen> {
  // Android Emulator: ws://10.0.2.2:8080
  // iOS Simulator / Web / Windows: ws://localhost:8080
  late final WebSocketChannel _channel;
  final List<Map<String, dynamic>> _newsList = [];

  @override
  void initState() {
    super.initState();
    _channel = WebSocketChannel.connect(Uri.parse('ws://10.0.2.2:8080'));

    _channel.stream.listen((message) {
      final decoded = jsonDecode(message) as Map<String, dynamic>;
      final type = decoded['type'];

      setState(() {
        if (type == 'initial_news') {
          _newsList
            ..clear()
            ..addAll(List<Map<String, dynamic>>.from(decoded['data']));
        } else if (type == 'new_news') {
          _newsList.insert(0, Map<String, dynamic>.from(decoded['data']));
        } else if (type == 'delete_news') {
          final deletedId = decoded['data']['id'];
          _newsList.removeWhere((item) => item['id'] == deletedId);
        }
      });
    });
  }

  @override
  void dispose() {
    _channel.sink.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Live News (WebSocket)')),
      body: ListView.builder(
        itemCount: _newsList.length,
        itemBuilder: (context, index) {
          final item = _newsList[index];
          return Card(
            margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            child: ListTile(
              title: Text(item['title'] ?? ''),
              subtitle: Text(item['body'] ?? ''),
              trailing: Chip(label: Text(item['category'] ?? 'General')),
            ),
          );
        },
      ),
    );
  }
}
```
