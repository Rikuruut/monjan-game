CREATE TABLE IF NOT EXISTS items(
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  device TEXT NOT NULL,
  kind TEXT NOT NULL,
  item TEXT NOT NULL,
  body TEXT NOT NULL,
  UNIQUE(device,kind,item)
);
CREATE INDEX IF NOT EXISTS by_device ON items(device,seq);
