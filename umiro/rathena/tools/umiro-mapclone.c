/* umiRO: makes rAthena map-cache entries for umiRO's own maps (umiro/README.md "Custom maps").
 * A custom map borrows the walkable cells of an official map under a new name:
 *   umiro-mapclone -o <out map_cache.dat> -i <official map_cache.dat> [-i <another>] <new>=<official> [<new>=<official> ...]
 * The official caches are searched in the order given.
 * The cell data is copied as it is (still compressed), so nothing of Gravity's leaves the server's own cache file.
 * The browser client draws the official map's art for the new name (umiro/client/map-aliases.txt). */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

#define NAME_LEN 12

static unsigned char *read_all(const char *path, long *size) {
	FILE *f = fopen(path, "rb");
	if (!f) { perror(path); return NULL; }
	fseek(f, 0, SEEK_END); *size = ftell(f); fseek(f, 0, SEEK_SET);
	unsigned char *buf = malloc(*size);
	if (!buf || fread(buf, 1, *size, f) != (size_t)*size) { fprintf(stderr, "cannot read %s\n", path); fclose(f); return NULL; }
	fclose(f);
	return buf;
}

int main(int argc, char **argv) {
	const char *outpath = NULL; const char *inpaths[8]; int nin = 0; int first_pair = argc;
	for (int a = 1; a < argc; a++) {
		if (!strcmp(argv[a], "-o") && a + 1 < argc) outpath = argv[++a];
		else if (!strcmp(argv[a], "-i") && a + 1 < argc && nin < 8) inpaths[nin++] = argv[++a];
		else { first_pair = a; break; }
	}
	if (!outpath || !nin || first_pair >= argc) { fprintf(stderr, "usage: %s -o out.dat -i official.dat [-i ...] new=official...\n", argv[0]); return 2; }
	unsigned char *in[8]; long size[8];
	for (int i = 0; i < nin; i++) { in[i] = read_all(inpaths[i], &size[i]); if (!in[i] || size[i] < 8) return 1; }
	FILE *out = fopen(outpath, "wb");
	if (!out) { perror(outpath); return 1; }
	unsigned char header[8] = {0}; fwrite(header, 1, 8, out);
	uint32_t total = 8; uint16_t written = 0; int failed = 0;
	for (int a = first_pair; a < argc; a++) {
		char *eq = strchr(argv[a], '=');
		if (!eq || eq - argv[a] >= NAME_LEN || strlen(eq + 1) >= NAME_LEN || eq == argv[a]) { fprintf(stderr, "bad pair: %s\n", argv[a]); failed = 1; continue; }
		char newname[NAME_LEN] = {0}; memcpy(newname, argv[a], eq - argv[a]);
		const char *source = eq + 1; int found = 0;
		for (int f = 0; f < nin && !found; f++) {
			uint16_t count; memcpy(&count, in[f] + 4, 2);
			long p = 8;
			for (int i = 0; i < count && p + 20 <= size[f]; i++) {
				int32_t len; memcpy(&len, in[f] + p + 16, 4);
				if (len < 0 || p + 20 + len > size[f]) break;
				if (strncmp((const char *)in[f] + p, source, NAME_LEN) == 0) {
					unsigned char entry[20]; memcpy(entry, in[f] + p, 20);
					memset(entry, 0, NAME_LEN); memcpy(entry, newname, strlen(newname));
					fwrite(entry, 1, 20, out); fwrite(in[f] + p + 20, 1, len, out);
					total += 20 + len; written++; found = 1;
					int16_t xs, ys; memcpy(&xs, in[f] + p + 12, 2); memcpy(&ys, in[f] + p + 14, 2);
					printf("umiro-mapclone: %s = %s (%dx%d, from %s)\n", newname, source, xs, ys, inpaths[f]);
					break;
				}
				p += 20 + len;
			}
		}
		if (!found) { fprintf(stderr, "umiro-mapclone: official map '%s' not found\n", source); failed = 1; }
	}
	fseek(out, 0, SEEK_SET);
	fwrite(&total, 4, 1, out); fwrite(&written, 2, 1, out);
	fclose(out);
	return failed;
}
