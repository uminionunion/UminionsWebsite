#!/usr/bin/perl
# umiRO ScholahRO (ScholahROv1.0.00): ScholahRO's own NPC sentences. entrypoint.sh runs this once, in the scholah world's
# container only, before the words step (scholah-npc-words.pl) and before the map server starts; every other world keeps
# rAthena's talk as it is.
#
#   perl scholah-npc-sentences.pl <npc-sentences.json> <npc folder>
#
# npc-sentences.json is { "old sentence": "ScholahRO's sentence" }, each sentence exactly as it stands between the quotes of
# a `mes "..."` line (escapes included). Only those quoted sentences change: the script around them, its variables, labels,
# menus and every name a script looks things up by stay as they are, so every NPC still works. tools/scholah-sentences.py
# checks each new sentence keeps the old one's colour codes, % codes, escapes and edge spaces before it goes in the table.
use strict;
use warnings;
use File::Find;
use JSON::PP;

my ($table, $dir) = @ARGV;
die "usage: perl scholah-npc-sentences.pl <npc-sentences.json> <npc folder>\n" unless $table && $dir && -d $dir;
open(my $fh, '<:raw', $table) or die "$table: $!\n";
my $json = do { local $/; <$fh> };
close $fh;
my $decoded = JSON::PP->new->utf8->decode($json);
my %new;
# The scripts are single-byte text: keep each sentence as the same bytes the script holds (latin1).
while (my ($old, $to) = each %$decoded) {
  next unless defined $to && length $to;
  my ($o, $t) = ($old, $to);
  utf8::encode($t) if $t =~ /[^\x00-\xff]/;
  utf8::downgrade($o, 1); utf8::downgrade($t, 1);
  $new{$o} = $t;
}

my ($files, $changed, $lines) = (0, 0, 0);
find({ no_chdir => 1, wanted => sub {
  return unless -f $_ && /\.txt$/;
  my $path = $_;
  open(my $in, '<:raw', $path) or return;
  my $text = do { local $/; <$in> };
  close $in;
  my $n = ($text =~ s/(\bmes\s+")((?:[^"\\\n]|\\.)*)(")/exists $new{$2} ? $1 . $new{$2} . $3 : $1 . $2 . $3/ge);
  my $count = 0;
  $files++;
  my $copy = $text;
  return unless $n;
  # Count the lines that really changed (the substitution above rewrites every mes, changed or not).
  open(my $chk, '<:raw', $path) or return;
  my $before = do { local $/; <$chk> };
  close $chk;
  return if $before eq $text;
  my @a = split /\n/, $before, -1; my @b = split /\n/, $text, -1;
  for my $i (0 .. $#a) { $count++ if defined $b[$i] && $a[$i] ne $b[$i]; }
  open(my $out, '>:raw', $path) or die "$path: $!\n";
  print $out $text;
  close $out;
  $changed++; $lines += $count;
} }, $dir);
print "[umiRO] ScholahRO: its own NPC sentences ($lines lines in $changed of $files files, " . scalar(keys %new) . " in the table)\n";
