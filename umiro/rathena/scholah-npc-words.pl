#!/usr/bin/perl
# umiRO ScholahRO (ScholahROv1.0.00, milestone 4: words): ScholahRO's own names in the talk of every NPC script the ScholahRO
# world loads. entrypoint.sh runs this once, in the scholah world's container only, before the map server starts; every other
# world keeps rAthena's talk as it is.
#
#   perl scholah-npc-words.pl <npc-words.txt> <npc folder>
#
# npc-words.txt ("old<TAB>new" per line, made by tools/gen-scholah-npc-words.py) turns the old game's towns, Kafra, items and
# monsters into ScholahRO's names. Only text the player reads changes:
#   * words inside a quoted string, matched with a capital as written (so "apple" in plain talk stays), whole words only;
#   * never a string that names an NPC or an event ("Name::Event", "Name#tag"), or a string given to a command that finds an
#     NPC or function by name (enablenpc, donpcevent, callfunc and the rest below), or a string compared with == or !=, so
#     every script still finds what it looks for;
#   * an NPC's shown name in its header line when the header gives it a separate unique name ("Kafra Employee::kaf_prontera"
#     shows "Porter"; scripts find it by kaf_prontera, which stays).
use strict;
use warnings;
use File::Find;

my ($list, $dir) = @ARGV;
die "usage: perl scholah-npc-words.pl <npc-words.txt> <npc folder>\n" unless $list && $dir && -d $dir;

my %new;
open(my $fh, '<:encoding(UTF-8)', $list) or die "$list: $!\n";
while (<$fh>) {
  chomp; s/\r$//;
  next if /^#/ || !/\t/;
  my ($old, $to) = split /\t/, $_, 2;
  $new{$old} = $to if length $old && defined $to;
}
close $fh;
my @olds = sort { length($b) <=> length($a) || $a cmp $b } keys %new;
my $alt = join '|', map { quotemeta } @olds;
# A whole word: not inside another word, except right after a colour code like ^0000ff.
my $word = qr/(?:(?<=\^[0-9A-Fa-f]{6})|(?<![A-Za-z0-9_]))($alt)(?![A-Za-z0-9_])/;
my $finders = qr/(?:enablenpc|disablenpc|hideonnpc|hideoffnpc|cloakonnpc|cloakoffnpc|donpcevent|doevent|unloadnpc|getnpcid|
  getnpcinfo|npcspeed|npcwalkto|npcstop|setnpcdisplay|callfunc|callsub|getvariableofnpc|set\s*getvariableofnpc|strnpcinfo|
  setcell|setwall|delwall|checkwall|getmapxy|attachnpctimer|detachnpctimer|initnpctimer|stopnpctimer|startnpctimer|setnpctimer|
  getnpctimer|instance_npcname|npcshopitem|npcshopadditem|npcshopdelitem|npcshopattach|callshop|getelementofarray|
  bg_create|bg_join|waitingroom|delwaitingroom|enablewaitingroomevent|disablewaitingroomevent|getwaitingroomstate|warpwaitingpc|
  kickwaitingroomall|getunitdata|setunitdata|unitwalk|movenpc|setnpcdir|query_sql|query_logsql|setd|getd|\.\@?\w+\$?\s*=)/x;

my ($files, $changed) = (0, 0);
# Variables a script fills with input (the player's typing). A string compared with one of these is a typed answer: it
# takes the new names too, so it still matches the NPC's hint, which has just been changed the same way.
my %typed;
my $var = qr/(?:\.?\@\w+\$|\$\@?\w+\$)/;
sub swap { my $s = shift; $s =~ s/$word/$new{$1}/g; return $s; }

sub fix_line {
  my $line = shift;
  # Header line: "map,x,y,dir<TAB>script<TAB>Shown Name::unique<TAB>sprite,{" (also duplicate(...) and shops).
  if ($line =~ /^([^\t\/]*)\t(script|shop|cashshop|itemshop|pointshop|marketshop|duplicate\([^)]*\))\t([^\t]+)\t(.*)$/s) {
    my ($where, $kind, $name, $rest) = ($1, $2, $3, $4);
    if ($name =~ /^(.*?)::(.+)$/ && index($1, '#') < 0) { $name = swap($1) . '::' . $2; }
    return "$where\t$kind\t$name\t$rest";
  }
  my $out = '';
  my $pos = 0;
  while ($line =~ /"((?:[^"\\]|\\.)*)"/g) {
    my ($start, $end, $text) = ($-[0], $+[0], $1);
    my $before = substr($line, 0, $start);
    my $after = substr($line, $end);
    my $answer = ($before =~ /($var)\s*(?:==|!=)\s*\(?\s*$/ && $typed{$1})
      || ($after =~ /^\s*\)?\s*(?:==|!=)\s*($var)/ && $typed{$1});
    my $keep = $text =~ /::|#/
      || (!$answer && ($before =~ /(?:==|!=)\s*\(?\s*$/ || $after =~ /^\s*\)?\s*(?:==|!=)/))
      || $before =~ /\b$finders\s*\(?\s*(?:[^;"]*,\s*)?$/;
    $out .= substr($line, $pos, $start - $pos) . '"' . ($keep ? $text : swap($text)) . '"';
    $pos = $end;
  }
  return $out . substr($line, $pos);
}

find({ no_chdir => 1, wanted => sub {
  return unless -f $_ && /\.txt$/;
  my $path = $_;
  open(my $in, '<:raw', $path) or return;
  local $/; my $body = <$in>; close $in;
  my $was = $body;
  %typed = map { $_ => 1 } ($body =~ /\binput\s+($var)/g);
  my @lines = split /(?<=\n)/, $body;
  my $comment = 0;
  for my $l (@lines) {
    # Leave block comments and // comment lines as they are.
    if ($comment) { $comment = 0 if $l =~ /\*\//; next; }
    if ($l =~ /^\s*\/\*/ && $l !~ /\*\//) { $comment = 1; next; }
    next if $l =~ /^\s*\/\//;
    $l = fix_line($l);
  }
  $body = join '', @lines;
  $files++;
  return if $body eq $was;
  open(my $out, '>:raw', $path) or die "$path: $!\n";
  print $out $body; close $out;
  $changed++;
}}, $dir);
print "[umiRO] ScholahRO: own names in the talk of $changed of $files NPC script files (" . scalar(@olds) . " names)\n";
